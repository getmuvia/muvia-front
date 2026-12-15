import SwiftUI
import UIKit

@main
struct MuviaARApp: App {
    @StateObject private var controller = RoomSessionController()
    @State private var request: RoomRequest = .defaultDemo

    private var spanish: Bool { Locale.preferredLanguages.first?.hasPrefix("es") == true }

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

            if controller.pieceCount > 0 {
                testMenu
            }

            Button {
                controller.reloadScene()
            } label: {
                Label(spanish ? "Reiniciar" : "Reset", systemImage: "arrow.counterclockwise")
                    .labelStyle(.iconOnly)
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

    private var testMenu: some View {
        Menu {
            Button {
                controller.toggleTouchAreas()
            } label: {
                if controller.showsTouchAreas {
                    Label(spanish ? "Ocultar áreas táctiles" : "Hide touch areas", systemImage: "eye.slash")
                } else {
                    Label(spanish ? "Ver áreas táctiles" : "Show touch areas", systemImage: "eye")
                }
            }
            if !request.items.isEmpty {
                if controller.comparisonIndex != nil {
                    Button(spanish ? "Volver al catálogo" : "Show all products") {
                        controller.showPieces(comparing: nil)
                    }
                }
                Section(spanish ? "Comparar con silla de demo" : "Compare with demo chair") {
                    ForEach(request.items.indices, id: \.self) { index in
                        Button("\(index + 1). \(request.items[index].title)") {
                            controller.showPieces(comparing: index)
                        }
                    }
                }
            }
        } label: {
            Label(spanish ? "Pruebas" : "Tests", systemImage: "slider.horizontal.3")
                .font(.subheadline.weight(.semibold))
                .padding(.horizontal, 14)
                .padding(.vertical, 10)
                .background(.ultraThinMaterial, in: Capsule())
        }
    }

    @ViewBuilder
    private var bottomStatus: some View {
        if controller.isLoading {
            HStack(spacing: 10) {
                ProgressView()
                Text(spanish ? "Cargando muebles…" : "Loading AR models…")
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
                Button(spanish ? "Reintentar" : "Retry") {
                    controller.reloadScene()
                }
                .font(.footnote.weight(.bold))
            }
            .padding(14)
            .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 12))
            .padding(.bottom, 24)
        } else if controller.pieceCount > 0 {
            VStack(spacing: 6) {
                if let index = controller.comparisonIndex, request.items.indices.contains(index) {
                    let chair = spanish ? "Silla de demo" : "Demo chair"
                    Text("\(chair) + \(request.items[index].title)")
                        .font(.subheadline.weight(.semibold))
                        .lineLimit(2)
                } else if let title = controller.selectedTitle {
                    Text(title).font(.subheadline.weight(.semibold)).lineLimit(1)
                }
                Text(spanish ? "Arrastra con un dedo. Gira o pellizca con dos."
                    : "Drag with one finger. Rotate or pinch with two.")
                    .font(.footnote.weight(.medium))
            }
            .multilineTextAlignment(.center)
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
            .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 12))
            .padding(.horizontal, 16)
            .padding(.bottom, 24)
        }
    }

    private func handleIncoming(_ url: URL) {
        let parsed = RoomRequest.parse(from: url)
        request = parsed
        controller.apply(request: parsed)
    }
}
