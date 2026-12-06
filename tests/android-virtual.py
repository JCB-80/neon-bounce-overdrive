"""Run the QA APK on a newly created, headless AVD under the shared device queue.

Only the newly created emulator and an isolated ADB server are controlled. The
project's release keys, other AVDs, physical devices and live service are not used.
"""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import time
import uuid

PROJECT = Path(__file__).resolve().parent.parent
QA = PROJECT / '.qa'
OUT = Path(os.environ.get('NEON_QA_OUTPUT_ROOT', r'F:\ChatGPT_Work\2026-10-28\neon-bounce-playfeel-android-20261206')) / 'android-final'
SDK = Path(os.environ['ANDROID_HOME'])
ADB = SDK / 'platform-tools' / 'adb.exe'
EMULATOR = SDK / 'emulator' / 'emulator.exe'
AVDMANAGER = SDK / 'cmdline-tools' / 'latest' / 'bin' / 'avdmanager.bat'
APK = PROJECT / 'android' / 'app' / 'build' / 'outputs' / 'apk' / 'debug' / 'app-debug.apk'
PACKAGE = 'com.haman.neonbounce.qa'
NO_WINDOW = getattr(subprocess, 'CREATE_NO_WINDOW', 0)


def free_port() -> int:
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        return sock.getsockname()[1]


def free_emulator_port() -> int:
    for port in range(5580, 5680, 2):
        sockets = []
        try:
            for number in (port, port + 1):
                sock = socket.socket()
                sock.bind(('127.0.0.1', number))
                sockets.append(sock)
            return port
        except OSError:
            continue
        finally:
            for sock in sockets:
                sock.close()
    raise RuntimeError('No unused emulator port pair is available')


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    QA.mkdir(parents=True, exist_ok=True)
    result = {'kind': 'isolated headless Android emulator', 'package': PACKAGE, 'passed': False}
    serial = None
    process = None
    verified_avd = False
    owned_server = False
    env = os.environ.copy()
    env['ANDROID_AVD_HOME'] = str(QA / 'avd')
    env['ANDROID_USER_HOME'] = str(QA / 'android-home')
    env['ANDROID_ADB_SERVER_PORT'] = str(free_port())
    Path(env['ANDROID_AVD_HOME']).mkdir(parents=True, exist_ok=True)
    Path(env['ANDROID_USER_HOME']).mkdir(parents=True, exist_ok=True)
    env['NEON_QA_OUTPUT_ROOT'] = str(OUT.parent)
    adb_server = env['ANDROID_ADB_SERVER_PORT']

    def run(args, *, timeout=45, check=True, data=None):
        completed = subprocess.run([str(arg) for arg in args], input=data, stdout=subprocess.PIPE,
                                   stderr=subprocess.STDOUT, text=True, env=env, timeout=timeout,
                                   creationflags=NO_WINDOW)
        if check and completed.returncode:
            raise RuntimeError(f'{Path(str(args[0])).name} exited {completed.returncode}: {completed.stdout[-1800:]}')
        return completed.stdout.strip()

    def adb(*args, timeout=45, check=True):
        return run([ADB, '-P', adb_server, *args], timeout=timeout, check=check)

    def device(*args, timeout=45, check=True):
        if not serial or not verified_avd:
            raise RuntimeError('Refusing device command before the test AVD is identified')
        return adb('-s', serial, *args, timeout=timeout, check=check)

    try:
        if not APK.is_file():
            raise FileNotFoundError('The isolated QA APK has not been built')
        result['apkSha256'] = hashlib.sha256(APK.read_bytes()).hexdigest()
        result['acceleration'] = run([EMULATOR, '-accel-check'], timeout=30)
        avd_name = 'neon_pulse_qa_' + uuid.uuid4().hex[:8]
        avd_path = Path(env['ANDROID_AVD_HOME']) / (avd_name + '.avd')
        result['avd'] = avd_name
        package = 'system-images;android-37.0;google_apis_playstore;x86_64'
        run([AVDMANAGER, 'create', 'avd', '--name', avd_name, '--package', package,
             '--device', 'pixel_5', '--path', avd_path], data='no\n', timeout=120)
        config = avd_path / 'config.ini'
        lines = config.read_text(encoding='utf-8').splitlines()
        settings = {'hw.ramSize': '2048', 'hw.cpu.ncore': '2', 'hw.lcd.width': '1080',
                    'hw.lcd.height': '2340', 'hw.lcd.density': '480'}
        for key, value in settings.items():
            lines = [line for line in lines if not line.startswith(key + '=')]
            lines.append(f'{key}={value}')
        config.write_text('\n'.join(lines) + '\n', encoding='utf-8')
        console = free_emulator_port()
        serial = f'emulator-{console}'
        result['serialKind'] = 'test-only emulator'
        started = adb('start-server', timeout=40)
        owned_server = 'daemon started successfully' in started.lower()
        if not owned_server:
            raise RuntimeError('Could not confirm ownership of the isolated ADB server')
        log = (QA / f'{avd_name}.log').open('w', encoding='utf-8')
        process = subprocess.Popen([str(EMULATOR), '-avd', avd_name, '-ports', f'{console},{console + 1}',
                                    '-no-window', '-no-boot-anim', '-no-snapshot-load', '-no-snapshot-save',
                                    '-no-audio', '-gpu', 'swiftshader_indirect', '-dns-server', '127.0.0.1'],
                                   env=env, stdout=log, stderr=subprocess.STDOUT, creationflags=NO_WINDOW)
        deadline = time.monotonic() + 360
        while time.monotonic() < deadline:
            if process.poll() is not None:
                raise RuntimeError(f'Test emulator exited before boot, code {process.returncode}; see {log.name}')
            state = adb('-s', serial, 'get-state', timeout=10, check=False)
            if state.strip() == 'device':
                name = adb('-s', serial, 'emu', 'avd', 'name', timeout=10, check=False)
                if avd_name in name:
                    verified_avd = True
                    break
            time.sleep(3)
        if not verified_avd:
            raise TimeoutError('The newly created emulator did not register with its isolated ADB server')
        while time.monotonic() < deadline:
            if device('shell', 'getprop', 'sys.boot_completed', timeout=10, check=False).strip() == '1':
                break
            time.sleep(4)
        else:
            raise TimeoutError('The isolated Android emulator did not finish booting')
        result['apiLevel'] = device('shell', 'getprop', 'ro.build.version.sdk')
        device('shell', 'wm', 'dismiss-keyguard', check=False)
        device('shell', 'cmd', 'connectivity', 'airplane-mode', 'enable', check=False)
        device('shell', 'svc', 'wifi', 'disable', check=False)
        device('shell', 'svc', 'data', 'disable', check=False)
        for _ in range(20):
            result['airplaneMode'] = device('shell', 'settings', 'get', 'global', 'airplane_mode_on', check=False).strip()
            result['wifiEnabled'] = device('shell', 'settings', 'get', 'global', 'wifi_on', check=False).strip()
            if result['airplaneMode'] == '1' and result['wifiEnabled'] == '0':
                break
            time.sleep(1)
        else:
            raise RuntimeError('Could not confirm that the test emulator is offline; refusing to start the app')
        device('shell', 'wm', 'size', '1080x2340')
        device('shell', 'wm', 'density', '480')
        result['install'] = device('install', '-r', str(APK), timeout=120)
        device('shell', 'am', 'start', '-W', '-n', f'{PACKAGE}/com.haman.neonbounce.MainActivity', timeout=60)
        pid = device('shell', 'pidof', PACKAGE).split()[0]
        cdp_port = free_port()
        device('forward', f'tcp:{cdp_port}', f'localabstract:webview_devtools_remote_{pid}')
        env.update({'NEON_ANDROID_ADB': str(ADB), 'NEON_ANDROID_ADB_PORT': adb_server,
                    'NEON_ANDROID_SERIAL': serial, 'NEON_ANDROID_PACKAGE': PACKAGE,
                    'NEON_ANDROID_CDP_PORT': str(cdp_port), 'NEON_ANDROID_OUT': str(OUT)})
        print('Isolated Android emulator booted; running WebView and touch checks.', flush=True)
        run(['node', PROJECT / 'tests' / 'android-webview.cjs'], timeout=240)
        proof_path = OUT / 'webview-report.json'
        result['webview'] = json.loads(proof_path.read_text(encoding='utf-8'))
        result['apkUnchanged'] = hashlib.sha256(APK.read_bytes()).hexdigest() == result['apkSha256']
        if not result['apkUnchanged'] or not result['webview'].get('passed'):
            raise RuntimeError('APK hash changed or the WebView scenario did not pass')
        result['passed'] = True
        print('Android emulator entry, touch, full song and fold-size checks passed.', flush=True)
    except Exception as error:
        result['error'] = str(error)
        print(f'Android virtual test did not pass: {error}', file=sys.stderr, flush=True)
    finally:
        if verified_avd:
            try:
                device('emu', 'kill', timeout=20, check=False)
                result['shutdown'] = 'requested for this test AVD only'
            except Exception as error:
                result['shutdownError'] = str(error)
        if process is not None:
            try:
                process.wait(timeout=30)
            except subprocess.TimeoutExpired:
                # This handle is the process created above, never an existing emulator.
                process.terminate()
                try:
                    process.wait(timeout=15)
                except subprocess.TimeoutExpired:
                    result['shutdownError'] = 'test emulator did not exit after terminate'
        if owned_server:
            try:
                adb('kill-server', timeout=20, check=False)
            except Exception:
                pass
        (OUT / 'android-report.json').write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
    if not result['passed']:
        raise SystemExit(1)


if __name__ == '__main__':
    main()
