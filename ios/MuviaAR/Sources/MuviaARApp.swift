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
        } else if !request.items.isEmpty || !controller.pieces.isEmpty {
            FurnitureTray(controller: controller, gestures: controller.gestures, spanish: spanish)
                .id(request.items.map(\.id))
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

    private var isCatalog: Bool {
        !controller.request.items.isEmpty && controller.comparisonIndex == nil
    }

    private var header: String {
        if !gestures.visiblePieces.isEmpty, gestures.editableCount == 0 {
            return spanish ? "Todo bloqueado" : "All locked"
        }
        return gestures.selectedTitle ?? (spanish ? "Muebles" : "Furniture")
    }

    var body: some View {
        VStack(spacing: 6) {
            HStack(spacing: 8) {
                Button {
                    expanded.toggle()
                } label: {
                    HStack {
                        Label(header, systemImage: "sofa").lineLimit(1)
                        Spacer()
                        if isCatalog {
                            Text("\(controller.pieces.count)/\(controller.request.items.count)")
                                .monospacedDigit()
                        }
                        Image(systemName: expanded ? "chevron.down" : "chevron.up")
                    }
                    .font(.subheadline.weight(.semibold))
                    .padding(.vertical, 12)
                    .contentShape(Rectangle())
                }
                .accessibilityHint(expanded
                    ? (spanish ? "Ocultar muebles" : "Collapse furniture list")
                    : (spanish ? "Mostrar muebles" : "Expand furniture list"))

                if controller.comparisonIndex != nil {
                    Button {
                        controller.showPieces(comparing: nil)
                    } label: {
                        Image(systemName: "xmark.circle")
                            .padding(.horizontal, 8)
                            .padding(.vertical, 12)
                    }
                    .accessibilityLabel(spanish ? "Volver a tus muebles" : "Return to your furniture")
                }
            }
            .padding(.horizontal, 16)

            if expanded {
                ScrollView(.horizontal, showsIndicators: true) {
                    HStack(spacing: 8) {
                        if isCatalog {
                            ForEach(controller.request.items.indices, id: \.self) { index in
                                catalogItem(at: index)
                            }
                        } else {
                            let visible = gestures.visiblePieces
                            ForEach(visible.indices, id: \.self) { index in
                                let piece = visible[index]
                                lockButton(piece, title: referenceTitle(piece, index: index), showTitle: true)
                                    .background(.regularMaterial, in: Capsule())
                            }
                        }
                    }
                    .padding(.horizontal, 16)
                    .padding(.bottom, 10)
                }
                if gestures.visiblePieces.count > 1 {
                    let allLocked = gestures.editableCount == 0
                    Button {
                        gestures.toggleAllLocks()
                    } label: {
                        Label(allLocked
                            ? (spanish ? "Desbloquear todos" : "Unlock all")
                            : (spanish ? "Bloquear todos" : "Lock all"),
                              systemImage: allLocked ? "lock.open" : "lock")
                            .font(.subheadline.weight(.semibold))
                            .padding(.vertical, 10)
                    }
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

    private func referenceTitle(_ piece: RoomPiece, index: Int) -> String {
        if let title = piece.title { return title }
        if controller.comparisonIndex != nil { return spanish ? "Silla de demo" : "Demo chair" }
        let name = index % 3 == 0 ? (spanish ? "Mesa" : "Table") : (spanish ? "Silla" : "Chair")
        return "\(index + 1). \(name)"
    }

    private func lockButton(_ piece: RoomPiece, title: String, showTitle: Bool) -> some View {
        let action = piece.isLocked ? (spanish ? "Desbloquear" : "Unlock") : (spanish ? "Bloquear" : "Lock")
        return Button {
            gestures.toggleLock(piece)
        } label: {
            HStack(spacing: 6) {
                Image(systemName: piece.isLocked ? "lock.fill" : "lock.open")
                if showTitle { Text(title).lineLimit(1) }
            }
            .font(.subheadline.weight(.semibold))
            .padding(.horizontal, 14)
            .padding(.vertical, 12)
            .contentShape(Rectangle())
        }
        .accessibilityLabel("\(action) \(title)")
    }

    private func catalogItem(at index: Int) -> some View {
        let piece = controller.pieces[index]
        let loading = controller.pending[index] != nil
        let failed = controller.failed.contains(index)
        let title = controller.request.items[index].title
        return HStack(spacing: 0) {
            Button {
                controller.togglePiece(at: index)
            } label: {
                HStack(spacing: 6) {
                    if loading {
                        ProgressView().controlSize(.small)
                    } else {
                        Image(systemName: piece != nil ? "checkmark.circle.fill" : failed ? "arrow.clockwise" : "plus.circle")
                    }
                    Text(title).lineLimit(1)
                }
                .font(.subheadline.weight(piece != nil ? .semibold : .regular))
                .padding(.horizontal, 14)
                .padding(.vertical, 12)
                .contentShape(Rectangle())
            }
            .accessibilityLabel(title)
            .accessibilityValue(actionLabel(at: index))
            .accessibilityAddTraits(piece != nil ? .isSelected : [])

            if let piece {
                Divider().padding(.vertical, 10)
                lockButton(piece, title: title, showTitle: false)
            }
        }
        .fixedSize(horizontal: false, vertical: true)
        .background(.regularMaterial, in: Capsule())
        .overlay {
            if piece != nil { Capsule().strokeBorder(.tint).allowsHitTesting(false) }
        }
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
        if gestures.visiblePieces.isEmpty {
            return spanish ? "Toca un mueble para añadirlo a tu espacio."
                : "Tap a piece to add it to your room."
        }
        if gestures.editableCount == 0 {
            return spanish ? "Toca un candado para volver a mover el mueble."
                : "Tap a lock to move that piece again."
        }
        if gestures.editableCount == 1 {
            return spanish ? "Usa toda la vista para mover, girar o escalar el mueble libre."
                : "Drag, rotate or pinch anywhere in the view to edit the unlocked piece."
        }
        return spanish ? "Mantén pulsado un mueble un segundo para bloquearlo."
            : "Hold a piece for one second to lock it."
    }
}
