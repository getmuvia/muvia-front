# MuviaAR — Native RealityKit Multi-Object Viewer (Sideloadly & App Clip)

This folder contains the native SwiftUI + RealityKit viewer that mounts **2 to 8 `.usdz` furniture pieces** simultaneously on a single horizontal floor anchor and installs native direct-touch gestures (`arView.installGestures([.translation, .rotation, .scale], for: piece)`) **independently on each piece**—the exact same 1-finger drag and 2-finger twist/pinch interaction as single-object AR Quick Look, without floor rings or arrow buttons.

## 1. Testing from Windows without a Mac (GitHub Actions + Sideloadly)

1. **Push a branch containing `ios/MuviaAR` and `.github/workflows/build-ios-ipa.yml`** (avoid pushing directly to `develop` so Firebase Hosting deployment is not triggered).
2. Open the **Actions** tab on GitHub, select the **Build iOS AR Viewer IPA** run, and download the **`MuviaAR-unsigned-ipa`** artifact (`MuviaAR.ipa`).
3. On Windows, install [Sideloadly](https://sideloadly.io/) (with Apple's standalone desktop iTunes & iCloud installed).
4. Connect your iPhone via USB, drag `MuviaAR.ipa` into Sideloadly, enter your free Apple ID, and click **Start**.
5. On your iPhone:
   - Trust your developer certificate under **Settings → General → VPN & Device Management**.
   - Enable **Developer Mode** under **Settings → Privacy & Security → Developer Mode** if prompted.
6. Run `npx ng serve --host 0.0.0.0` on Windows, open `http://<YOUR_PC_IP>:4200/ar-lab/app-clip` in Safari on your iPhone, pick **2 or more products with USDZ models** (or keep the 3-piece sample set), and tap **Open in AR viewer (Sideloadly)** (`muvia-ar://room?...`).

## 2. Promoting to a Zero-Install Production App Clip

The exact same `Sources/` files (`MuviaARApp.swift`, `RealityRoomView.swift`, `DemoFurnitureFactory.swift`, `RoomRequest.swift`) already listen to `NSUserActivityTypeBrowsingWeb` for `https://app.getmuvia.com/ar-clip?...`:

1. Enroll in the **Apple Developer Program** and create an iOS parent app + **App Clip target** (`com.muvia.app.Clip`, `< 15 MB`) sharing `Sources/`.
2. Add the **Associated Domains** entitlement (`appclips:app.getmuvia.com`) to the App Clip target.
3. Serve `/.well-known/apple-app-site-association` on your production domain with `Content-Type: application/json`:
   ```json
   {
     "appclips": {
       "apps": ["<TEAM_ID>.com.muvia.app.Clip"]
     }
   }
   ```
4. Configure the Default App Clip Experience in **App Store Connect** for `https://app.getmuvia.com/ar-clip`. Buyers visiting `/ar-lab/app-clip` (or `/ar-space`) in Safari will see the instant native App Clip card without installing the full app.
