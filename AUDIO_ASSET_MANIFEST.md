# BULGARIUM audio asset manifest

A clean source checkout uses original synth-rendered music and effects. The local licensed build adds six Sonniss recordings; it contains no paid music or SoundCloud previews. The music selections below are owner-supply recommendations based on the published preview listings and catalogues, not a listening comparison.

## Score and ambience

The bundled original score uses lute, reed, bowed-string and horn synthesis with a shared D-centered motif. The lobby and atlas use a 2+2+3 pulse; warfare shifts to 2+2+2+3 and siege to 2+3+2, with lower drones and skin-drum accents. Rendered loops are mono 24 kHz, with note tails wrapped across the loop boundary. Victory and defeat are distinct 2.8-second one-shots; the wind and bird bed is independent of the score.

| Runtime cue | Game state | Playback | Licensed selection and rationale |
|---|---|---|---|
| `menu` | Court, account screens, settings | Loop | [Joel Steudler, Kingdoms and Conquest](https://joelsteudler.itch.io/kingdoms-and-conquest-music-pack): **Capital City**, a court cue rather than a battle theme. |
| `matchmaking` | Public queue or private lobby | Loop | Steudler: **Marching to Battle**, a muster cue that anticipates battle rather than scoring the fight itself. |
| `exploration` | Intro, castle placement, expansion and expansion trivia | Loop | Steudler: **Land of Plenty**, the field cue for the open atlas and territorial growth. |
| `warfare` | War map, territorial duel and territorial tiebreaker | Loop | Steudler: **Raiding Party**, for repeated small engagements without using the siege theme. |
| `siege` | Castle assault and castle tiebreaker | Loop | Steudler: **Breach the Walls**, reserved for fortress escalation; alternative: **Ironworks (loop)** from [Andrea Baroni’s catalogue](https://andreabaroni.com/musicpacks/TOC-DarkOrchestra_MedievalEpic.pdf). |
| `victory` | Winner’s result folio | One-shot | Steudler’s victory music event (select from the supplied files); alternative: Baroni’s **Success 1** stinger. |
| `defeat` | Non-winner’s result folio | One-shot | Steudler’s defeat music event (select from the supplied files); alternative: Baroni’s **Failure** stinger. |
| `ambience` | Atlas, including war and siege | Quiet loop on SFX bus | Original wind/bird synthesis in a clean checkout; Sonniss forest recording in the licensed build (see below). |

[Steudler public previews](https://soundcloud.com/joel-steudler/sets/kingdoms-and-conquest-music-pack) · [Baroni pack and preview](https://cyberleaf.itch.io/dark-orchestra-medieval-epic) · [Sonniss download and licence](https://gdc.sonniss.com/) · [Optional Magic Sound Effects pack](https://magicsoundeffects.itch.io/medieval-fantasy-game-sound-effects)

## Effects

| Cue filename stem | Trigger | Original cue |
|---|---|---|
| `click` | Enabled buttons and numerical shortcuts | Short steel-on-steel tap; an inharmonic ring and filtered impact in the source-only build. |
| `select` | Valid castle, territory or attack selection | Two-note map marker and soft tap. |
| `correct`, `wrong` | Answer revealed | Ascending open interval or softened descending response. |
| `conquest`, `castle` | Territory captured, or enemy castle falls | Distinct rising motifs and impacts. |
| `intro`, `march`, `siege` | Intro, troops advancing, and siege resolution | Low horn intervals, paired drum pulses, or a low siege impact. |

## Imported Sonniss recordings

Downloaded 2026-12-03 from the [official GDC 2026 Part 9 torrent](https://downloads.sonniss.com/GameAudioGDCPart9.torrent) under the [Sonniss GDC Bundle Licence v2.0](https://sonniss.com/gdc-bundle-license/). Original WAV files, torrent metadata and the original published licence HTML snapshot are in `apps/client/src/audio/licensed/source/sonniss/`. Delivery files in `apps/client/src/audio/licensed/sfx/` are AAC at 44.1 kHz; Vite copies only these delivery files to the browser build.

| Delivery file | Original filename | Vendor | Edit |
|---|---|---|---|
| `click.m4a` | `WEAPSwrd_Sword Slide Cuts, Metallic, Impact CM4 2_344 Audio_Medieval Weapons Vol 2.wav` | 344 Audio | 0.15–0.41 s, mono, 0.11 s fade-out |
| `select.m4a` | `WEAPSwrd_Sword Slide Cuts, Metallic, Impact CM4 2_344 Audio_Medieval Weapons Vol 2.wav` | 344 Audio | First 1.60 s, mono, 0.40 s fade-out |
| `siege.m4a` | `WEAPBlnt_Spear And Stick Impact, Wooden MKH 2_344 Audio_Medieval Weapons Vol 2.wav` | 344 Audio | First 3.20 s, stereo, 0.80 s fade-out |
| `march.m4a` | `WEAPArmr_Metal Shield Spin On Floor, Buckler MKH_344 Audio_Medieval Weapons Vol 2.wav` | 344 Audio | First 5.00 s, stereo, 1.20 s fade-out |
| `conquest.m4a` | `DSGNBram____Cinematic Horn Braam, Epic, Cinematic, Dark, Instrument, Huge-32.wav` | Jake Fielding | First 5.00 s, stereo, 1.40 s fade-out |
| `ambience.m4a` | `AMBSubn_Ambience, Forest Crickets, Birds, Connecticut 02_344 Audio_East Coast America.wav` | 344 Audio | Full 52.30 s recording, stereo; not a Bulgarian field recording |

## Installing licensed media

1. Download from the vendor under the project owner’s licence. Keep unchanged masters and the supplied licence files under `apps/client/src/audio/licensed/source/<vendor>/`. For Sonniss, keep the licence version in force on the download date. Do not treat previews as licensed game files.
2. Place browser-ready files at `apps/client/src/audio/licensed/music/<cue>.m4a` or `apps/client/src/audio/licensed/sfx/<cue>.m4a`. Vite also discovers `.ogg`, `.mp3`, and `.wav`; use one delivery file per cue. The originals and licence files are neither imported by the client nor tracked by default. Supply delivery files to the licensed build environment before running Vite, and use deployment/redistribution terms applicable to that build.
3. Export the loop cues with sample-aligned loop endpoints and no leading/trailing padding. Audition the **decoded browser loop**, not just the DAW source. Use a compact encoding, mono for single-source effects, and match cue loudness before delivery. Results are not looped.
4. Record each delivered file, vendor, original filename, download date, licence version and edits. Original cues cover missing slots and failed decodes, or play immediately if a short effect has not finished loading.

Four mix controls (master, music, effects, mute) persist on the device. Playback waits for a trusted gesture. Scene changes crossfade on the audio clock; outgoing music is stopped, not left running underneath. The atlas ambience remains independent of music volume. Reduced motion lowers cinematic impact effects without removing answer or input feedback.
