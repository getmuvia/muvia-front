import SwiftUI
import UIKit

@main
struct MuviaARApp: App {
    @StateObject private var controller = RoomSessionController()
    @State private var request: RoomRequest = .defaultDemo

    var body: some Scene {
        WindowGroup {
            ZStack(alignment: .top) {
                RealityRoomContainer(controller: controller)
                    .ignoresSafeArea()

                topBar
            }
            .overlay(alignment: .bottom) {
                bottomStatus
            }
            .onOpenURL { incomingURL in
                handleIncoming(incomingURL)
            }
            .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
                if let incomingURL = activity.webpageURL {
                    handleIncoming(incomingURL)
                }
            }
        }
    }

    private var topBar: some View {
        HStack(spacing: 12) {
            if let returnURL = request.returnURL {
                Button {
                    UIApplication.shared.open(returnURL)
                } label: {
                    Label("Safari", systemImage: "chevron.left")
                        .font(.subheadline.weight(.semibold))
                        .padding(.horizontal, 14)
                        .padding(.vertical, 10)
                        .background(.ultraThinMaterial, in: Capsule())
                }
            }

            Spacer()

            Button {
                controller.reloadScene()
            } label: {
                Label("Reset", systemImage: "arrow.counterclockwise")
                    .font(.subheadline.weight(.semibold))
                    .padding(.horizontal, 14)
                    .padding(.vertical, 10)
                    .background(.ultraThinMaterial, in: Capsule())
            }
        }
        .foregroundStyle(.primary)
        .padding(.horizontal, 16)
        .padding(.top, 12)
    }

    @ViewBuilder
    private var bottomStatus: some View {
        if controller.isLoading {
            HStack(spacing: 10) {
                ProgressView()
                Text("Loading AR models…")
                    .font(.footnote.weight(.medium))
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
            .background(.ultraThinMaterial, in: Capsule())
            .padding(.bottom, 24)
        } else if let error = controller.errorMessage {
            VStack(spacing: 8) {
                Text(error)
                    .font(.footnote.weight(.medium))
                Button("Retry") {
                    controller.reloadScene()
                }
                .font(.footnote.weight(.bold))
            }
            .padding(14)
            .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 12))
            .padding(.bottom, 24)
        } else if let catalog = controller.catalog {
            CatalogControls(room: catalog)
        } else if controller.demoCount > 0 {
            Text("\(controller.demoCount) pieces · Drag with 1 finger, rotate/pinch with 2")
                .font(.footnote.weight(.medium))
                .padding(.horizontal, 16)
                .padding(.vertical, 10)
                .background(.ultraThinMaterial, in: Capsule())
                .padding(.bottom, 24)
        }
    }

    private func handleIncoming(_ url: URL) {
        let parsed = RoomRequest.parse(from: url)
        request = parsed
        controller.apply(request: parsed)
    }
}

private struct CatalogControls: View {
    @ObservedObject var room: CatalogInteraction
    private var spanish: Bool { Locale.preferredLanguages.first?.hasPrefix("es") == true }

    var body: some View {
        VStack(spacing: 8) {
            if room.placed {
                Menu {
                    Button(spanish ? "Selección táctil" : "Select by touch") { room.lock(nil) }
                    ForEach(room.titles.indices, id: \.self) { index in
                        Button("\(index + 1). \(room.titles[index])") { room.lock(index) }
                    }
                } label: {
                    Label(title, systemImage: room.locked ? "lock.fill" : "chevron.up.chevron.down")
                        .font(.subheadline.weight(.semibold))
                        .lineLimit(1)
                        .padding(.horizontal)
                        .padding(.vertical, 10)
                }
            }
            Text(hint)
                .font(.footnote.weight(.medium))
                .multilineTextAlignment(.center)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 10)
        .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 12))
        .padding(.horizontal, 16)
        .padding(.bottom, 24)
    }

    private var title: String {
        if let index = room.selected { return room.titles[index] }
        return spanish ? "Elegir mueble" : "Choose furniture"
    }

    private var hint: String {
        if !room.placed {
            if room.missedFloor {
                return spanish ? "Mueve el iPhone despacio y vuelve a tocar el suelo."
                    : "Move the device slowly and tap the floor again."
            }
            return spanish ? "Toca el suelo para colocar los muebles."
                : "Tap the floor to place your furniture."
        }
        if room.locked {
            return spanish ? "Toca el suelo para traer este mueble o arrastra para moverlo."
                : "Tap the floor to bring this piece here or drag to move it."
        }
        return spanish ? "Arrastra un mueble. Gira o pellizca con dos dedos."
            : "Drag a piece. Rotate or pinch with two fingers."
    }
}
