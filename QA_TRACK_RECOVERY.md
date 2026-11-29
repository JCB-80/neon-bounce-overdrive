# Neon Bounce Overdrive track recovery verification

Baseline: b4d1eff2115f145ef6d3a951675f1379f3c6ae19 (matches remote HEAD when inspected). No supplied original specification file was found in the checked project; the source describes a music-synchronized stage and generated fallback rather than confirming the complete original design.

The browser regression simulated two temporary recording failures. Before the fix, only one fetch occurred and the saved synthesized fallback was treated as the original recording on every subsequent attempt. After the fix, fallback audio is paired with its proper chart, the recording is retried, and successful recovery switches to the recorded audio and its FFT chart. There were three fetch attempts across four loads, as expected.

Verified: npm run build succeeded (existing large-bundle warning); browser test tests/track-recovery.cjs passed, including starting the game from its regular Play button at 390×844 and observing the rendered canvas and advancing progress bar. Timing rules, scoring, bounce physics, and replay behavior were not changed. Physical phone/Bluetooth behavior, multiplayer, APK, and store release were not verified.
