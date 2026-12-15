import SwiftUI
import UIKit

@main
struct MuviaARApp: App {
    @StateObject private var controller = RoomSessionController()
    private var request: RoomRequest { controller.request }

    private var spanish: Bool { Locale.preferredLanguages.first?.hasPrefix("es") == true }

    var body: some Scene {
        WindowGroup {
            ZStack(alignment: .top) {
                RealityRoomContainer(controller: controller)
                    .ignoresSafeArea()

                topBar
            }
            .overlay { ScaleIndicator(gestures: controller.gestures) }
            .overlay(alignment: .bottom) {
                bottomStatus
                    .padding(.horizontal, 16)
                    .padding(.bottom, 12)
            }
            .onOpenURL { incomingURL in
                controller.apply(request: RoomRequest.parse(from: incomingURL))
            }
            .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
                if let incomingURL = activity.webpageURL {
                    controller.apply(request: RoomRequest.parse(from: incomingURL))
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

            if !controller.pieces.isEmpty {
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
                    Button(spanish ? "Volver a tus muebles" : "Return to your furniture") {
                        controller.showPieces(comparing: nil)
                    }
                }
                Section(spanish ? "Comparar con silla de demo" : "Compare with demo chair") {
                    ForEach(request.items.indices.filter { controller.pieces[$0] != nil }, id: \.self) { index in
                        Button("\(index + 1). \(request.items[index].title)") {
                            controller.showPieces(comparing: index)
                        }
                        .disabled(!controller.pending.isEmpty)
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
        if controller.sceneFailed {
            Button(spanish ? "No se pudo crear la escena. Reintentar" : "Scene unavailable. Retry") {
                controller.reloadScene()
            }
            .padding()
            .background(.ultraThinMaterial, in: Capsule())
        } else if let index = controller.comparisonIndex, request.items.indices.contains(index) {
            let chair = spanish ? "Silla de demo" : "Demo chair"
            Button {
                controller.showPieces(comparing: nil)
            } label: {
                Label("\(chair) + \(request.items[index].title)", systemImage: "xmark.circle")
                    .font(.subheadline.weight(.semibold))
                    .lineLimit(2)
                    .padding()
                    .background(.ultraThinMaterial, in: Capsule())
            }
            .accessibilityHint(spanish ? "Volver a tus muebles" : "Return to your furniture")
        } else if !request.items.isEmpty {
            FurnitureTray(controller: controller, gestures: controller.gestures, spanish: spanish)
                .id(request.items.map(\.id))
        } else if !controller.pieces.isEmpty {
            Text(spanish ? "Arrastra, gira o pellizca. Doble toque para volver al 100 %."
                : "Drag, rotate or pinch. Double-tap to restore 100%.")
                .font(.footnote.weight(.medium))
                .multilineTextAlignment(.center)
                .padding()
                .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 12))
        }
    }
}

private struct ScaleIndicator: View {
    @ObservedObject var gestures: RoomGestures

    var body: some View {
        if let percent = gestures.scalePercent {
            Text("\(percent)%")
                .font(.headline.monospacedDigit())
                .padding(.horizontal, 16)
                .padding(.vertical, 10)
                .background(.regularMaterial, in: Capsule())
                .allowsHitTesting(false)
        }
    }
}

private struct FurnitureTray: View {
    @ObservedObject var controller: RoomSessionController
    @ObservedObject var gestures: RoomGestures
    let spanish: Bool
    @State private var expanded = true

    var body: some View {
        VStack(spacing: 6) {
            Button {
                expanded.toggle()
            } label: {
                HStack {
                    Label(gestures.selectedTitle ?? (spanish ? "Muebles" : "Furniture"), systemImage: "sofa")
                        .lineLimit(1)
                    Spacer()
                    Text("\(controller.pieces.count)/\(controller.request.items.count)")
                        .monospacedDigit()
                    Image(systemName: expanded ? "chevron.down" : "chevron.up")
                }
                .font(.subheadline.weight(.semibold))
                .padding(.horizontal, 16)
                .padding(.vertical, 10)
                .contentShape(Rectangle())
            }
            .accessibilityLabel(expanded
                ? (spanish ? "Ocultar muebles" : "Collapse furniture list")
                : (spanish ? "Mostrar muebles" : "Expand furniture list"))

            if expanded {
                ScrollView(.horizontal, showsIndicators: true) {
                    HStack(spacing: 8) {
                        ForEach(controller.request.items.indices, id: \.self) { index in
                            toggle(at: index)
                        }
                    }
                    .padding(.horizontal, 16)
                    .padding(.bottom, 10)
                }
                Text(hint)
                    .font(.footnote)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 16)
                    .padding(.bottom, 10)
            }
        }
        .foregroundStyle(.primary)
        .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 12))
    }

    private func toggle(at index: Int) -> some View {
        let active = controller.pieces[index] != nil
        let loading = controller.pending[index] != nil
        let failed = controller.failed.contains(index)
        let title = controller.request.items[index].title
        return Button {
            controller.togglePiece(at: index)
        } label: {
            HStack(spacing: 6) {
                if loading {
                    ProgressView().controlSize(.small)
                } else {
                    Image(systemName: active ? "checkmark.circle.fill" : failed ? "arrow.clockwise" : "plus.circle")
                }
                Text(title).lineLimit(1)
            }
            .font(.subheadline.weight(active ? .semibold : .regular))
            .padding(.horizontal, 14)
            .padding(.vertical, 12)
            .background(.regularMaterial, in: Capsule())
            .overlay {
                if active { Capsule().strokeBorder(.tint) }
            }
        }
        .accessibilityLabel(title)
        .accessibilityValue(actionLabel(at: index))
        .accessibilityAddTraits(active ? .isSelected : [])
    }

    private func actionLabel(at index: Int) -> String {
        if controller.pending[index] != nil { return spanish ? "Cancelar carga" : "Cancel loading" }
        if controller.failed.contains(index) { return spanish ? "Reintentar" : "Retry" }
        if controller.pieces[index] != nil { return spanish ? "Quitar" : "Remove" }
        return spanish ? "Añadir" : "Add"
    }

    private var hint: String {
        if !controller.failed.isEmpty {
            return spanish ? "No se pudo cargar un mueble. Toca ↻ para reintentar."
                : "A piece failed to load. Tap ↻ to retry."
        }
        if !controller.pending.isEmpty {
            return spanish ? "Toca el mueble que se está cargando para cancelar."
                : "Tap a loading piece to cancel."
        }
        if controller.pieces.isEmpty {
            return spanish ? "Toca un mueble para añadirlo a tu espacio."
                : "Tap a piece to add it to your room."
        }
        return spanish ? "Desmarca para quitar. Doble toque en el mueble para volver al 100 %."
            : "Uncheck to remove. Double-tap the piece to restore 100%."
    }
}
