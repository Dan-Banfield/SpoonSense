<div align="center">
  <img src="SpoonSense/Assets.xcassets/Mascot.imageset/spoon.png" width="128" height="128" alt="SpoonSense spoon mascot">
  <h1>SpoonSense</h1>
  <p><strong>Compare Wetherspoon portions by price.</strong></p>
  <p>Pick a pub to see which dishes offer the most calories for your money and how drinks compare by UK alcohol units per pound or euro.</p>
  <p><strong><a href="https://spoons.danbanfield.co.uk/">Try SpoonSense in your browser</a></strong> · No download needed.</p>
  <p>
    <a href="https://github.com/Dan-Banfield/SpoonSense/releases/latest"><img src="https://img.shields.io/badge/Download-iPhone_IPA-FFCB4A?labelColor=241832" alt="Download the iPhone IPA"></a>
    <a href="https://www.swift.org/"><img src="https://img.shields.io/badge/Swift-6-FFCB4A?labelColor=241832" alt="Swift 6"></a>
    <a href="https://developer.apple.com/xcode/swiftui/"><img src="https://img.shields.io/badge/UI-SwiftUI-91E6C2?labelColor=241832" alt="SwiftUI"></a>
    <a href="project.yml"><img src="https://img.shields.io/badge/iOS-27%2B-91E6C2?labelColor=241832" alt="iOS 27 or newer"></a>
  </p>
  <a href="https://spoons.danbanfield.co.uk/"><img src="docs/media/spoonsense-story.png" width="320" alt="Try SpoonSense to find the best value food and pints at your local"></a>
</div>

## Why I built SpoonSense

I’m a broke student, and I wanted to get more for my money when I go to Spoons. Comparing two portions from the menu takes a bit of maths, especially when they come in different sizes.

I built SpoonSense so I could pick a pub and compare food by calories per pound and drinks by UK alcohol units per pound. I can tap any result to see the portion, the price and how the app worked it out.

## From pub to portion

### 1. Pick a pub

Search by pub name, town or postcode. Use **Find pubs near me** to sort by distance if you grant location access. The app remembers the pub you last selected.

### 2. Browse the rankings

Food rankings use menu headings and dish names to identify standalone meals, including butties and wraps. Sides, extras, snacks, desserts and unrecognised dishes are skipped. There is no minimum price or calorie threshold.

Switch between **Food** and **Alcohol** and narrow the list by category. The top card shows the best score for that selection, followed by the runners-up. Some closed menus are still available to browse. Their items are marked **Off hours**, and prices may change.

<p align="center">
  <img src="docs/media/food-rankings.png" width="290" alt="Food rankings at Beckett’s Bank, with the Burgers filter selected and an off-hours notice">
  <img src="docs/media/alcohol-rankings.png" width="290" alt="Alcohol rankings at Beckett’s Bank, with Stowford Press Apple cider at the top">
</p>

### 3. Check the calculation

Tap a result to see the serving size, menu section and the calculation using the listed price. The detail sheet also shows the original menu description and, for drinks, the ABV when the menu provides it.

## Under the hood

![SpoonSense data flow. Wetherspoon venue and menu data goes through PubService and the serving parser, then appears in the SwiftUI pub picker and rankings.](docs/media/architecture.png)

1. **Menu loading.** The app requests active and unavailable menu lists with the same refresh timestamp for each sales area, then fetches that area's menu details concurrently. If some requests fail, the app can still display the results that loaded and flag the rankings as incomplete. [PubService.swift](SpoonSense/PubService.swift)
2. **Portion-level scoring.** The parser needs a positive price and a calorie or UK alcohol unit value for each serving. It can calculate alcohol units from recognised serving volumes and ABV. The score divides calories or units by the listed price. [Menu.swift](SpoonSense/Menu.swift)
3. **Duplicate listings.** Food is grouped by product and portion size. Drinks are grouped by name. When the same drink is listed more than once, an orderable serving takes precedence. Among equally available sizes, the app selects the one with the most units before scoring it. [Menu.swift](SpoonSense/Menu.swift)
4. **Checks.** The CI suite runs 15 assertions against a bundled menu fixture covering scoring, serving sizes, categories, description handling and off-hours listings. A separate manual check uses The Sugar Loaf's live menu and requires both rankings to return results without partial failures. [Fixture checks](Tests/main.swift) · [Live check](Tests/Live/main.swift)

## Quick start

### Install on an iPhone

Download the unsigned `SpoonSense.ipa` from GitHub Releases. Use AltStore or Sideloadly to sign it and install it on an iPhone running iOS 27 or later. [GitHub Releases](https://github.com/Dan-Banfield/SpoonSense/releases/latest)

### Build from source

Use macOS with Xcode 27 and XcodeGen. Run these commands from the repository root, then select the `SpoonSense` scheme and launch it in an iPhone simulator. [XcodeGen](https://github.com/yonaskolb/XcodeGen)

```sh
xcodegen generate
open SpoonSense.xcodeproj
```

The app connects directly to Wetherspoon's Order and Pay service. You need an internet connection to load venues and menus. Local builds use the same upstream service without any additional configuration.

### Run the menu checks

```sh
xcrun swiftc -swift-version 6 SpoonSense/Menu.swift Tests/main.swift -o /tmp/spoonsense-checks
/tmp/spoonsense-checks
```

The manual smoke test makes live requests to the upstream menu service.

```sh
xcrun swiftc -swift-version 6 SpoonSense/Menu.swift SpoonSense/PubService.swift Tests/Live/main.swift -o /tmp/spoonsense-live
/tmp/spoonsense-live
```

### IPA builds

GitHub Actions runs the fixture checks, builds the iPhone app and verifies the unsigned archive. Runs on `main` upload the IPA as the `SpoonSense-iOS27` artifact. Tags starting with `v` also publish it as a release asset. [Workflow](.github/workflows/ipa.yml) · [Build artifacts](https://github.com/Dan-Banfield/SpoonSense/actions/workflows/ipa.yml)

### Repository layout

```text
SpoonSense/                SwiftUI screens, menu service, ranking logic and assets
Tests/main.swift           Menu parsing and ranking fixture checks
Tests/Live/main.swift      Manual smoke test against The Sugar Loaf
docs/media/                Architecture diagram
.github/workflows/ipa.yml  IPA build and release workflow
project.yml                XcodeGen project definition
```

## Credits

Built by Dan Banfield. [GitHub profile](https://github.com/Dan-Banfield)

Venue and menu data come from Wetherspoon Order and Pay. [Order and Pay](https://order.jdwetherspoon.com)
