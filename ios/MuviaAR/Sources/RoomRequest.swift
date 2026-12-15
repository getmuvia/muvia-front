import Foundation

struct RemoteFurnitureItem: Equatable, Identifiable {
    let id: String
    let title: String
    let modelURL: URL
}

struct RoomRequest: Equatable {
    let items: [RemoteFurnitureItem]
    let demoCount: Int
    let returnURL: URL?

    static let defaultDemo = RoomRequest(items: [], demoCount: 3, returnURL: nil)

    static func parse(from url: URL) -> RoomRequest {
        guard let components = URLComponents(url: url, resolvingAgainstBaseURL: false) else {
            return .defaultDemo
        }
        let queryItems = components.queryItems ?? []
        let urls = queryItems.filter { $0.name == "u" }.compactMap { $0.value }
        let titles = queryItems.filter { $0.name == "t" }.compactMap { $0.value }

        var parsedItems: [RemoteFurnitureItem] = []
        for (index, rawURL) in urls.prefix(8).enumerated() {
            guard let modelURL = URL(string: rawURL),
                  let scheme = modelURL.scheme?.lowercased(),
                  scheme == "https" || scheme == "http" else {
                continue
            }
            let title = index < titles.count && !titles[index].isEmpty
                ? titles[index]
                : "Piece \(index + 1)"
            parsedItems.append(
                RemoteFurnitureItem(id: "\(index)-\(rawURL)", title: title, modelURL: modelURL)
            )
        }

        let returnURL = queryItems
            .first(where: { $0.name == "returnUrl" })?
            .value
            .flatMap(URL.init(string:))
            .flatMap { candidate in
                guard let scheme = candidate.scheme?.lowercased(),
                      scheme == "https" || scheme == "http" else {
                    return nil
                }
                return candidate
            }

        if parsedItems.count >= 2 {
            return RoomRequest(items: parsedItems, demoCount: 0, returnURL: returnURL)
        }

        let requestedDemo = queryItems
            .first(where: { $0.name == "demo" })?
            .value
            .flatMap(Int.init) ?? 3
        let clampedDemo = min(max(requestedDemo, 2), 6)
        return RoomRequest(items: [], demoCount: clampedDemo, returnURL: returnURL)
    }
}
