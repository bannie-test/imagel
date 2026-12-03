# Melody Maker (Android)

**Download:** [MelodyMaker.apk](MelodyMaker.apk) (Android 6.0+). Open it on your phone and allow "Install unknown apps".

Compose music by choosing an instrument for each track and typing notes (or tapping the on-screen piano).
Everything runs offline; sounds are synthesized live (no sample downloads).

## Features
- Multiple tracks, 17 instruments: Piano, Electric Piano, Organ, Acoustic Guitar, Bass, Violin, Cello,
  String Ensemble, Choir, Trumpet, Clarinet, Flute, Marimba, Music Box, Synth Lead, Synth Pad, Drum Kit
- Note input: `C4 D# Bb3`, solfège `Do Re Mi Fa Sol La Si`, durations `/w /h /q /e /s /8t /q.`,
  chords `C4+E4+G4` or `Cmaj3 Am Gdom7`, rests `R`, ties `~`, repeats `[ ... ]x4`, drums `K S H O C T L P`
- Piano roll preview with playhead; tempo, beats per bar, transpose, reverb, loop, mute/solo, volume/pan
- **Audio → Notes**: convert an MP3/WAV/M4A/OGG melody into editable note symbols (pitch detection + tempo detection)
- Save songs on the device; export **WAV** (audio) and **MIDI** (open in MuseScore, FL Studio, etc.)

## Build
```
sudo apt install android-sdk-platform-23 aapt apksigner zipalign dalvik-exchange default-jdk
./build.sh            # -> MelodyMaker.apk (signed with a generated debug key)
```
The UI is `assets/index.html` (open it in a desktop browser to develop quickly);
`src/.../MainActivity.java` is a WebView shell that also saves exported files via the system file picker.
