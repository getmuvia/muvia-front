import SwiftUI
import UIKit

@main
struct MuviaARApp: App {
    @StateObject private var controller = RoomSessionController()
    @State private var request: RoomRequest = .defaultDemo

    var body: some Scene {
        WindowGroup {
            ZStack(alignment: .top) {
                RealityRoomContainer(controller: controller, initialRequest: request)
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
        } else if controller.loadedCount > 0 {
            Text("\(controller.loadedCount) pieces · Drag with 1 finger, rotate/pinch with 2")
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
