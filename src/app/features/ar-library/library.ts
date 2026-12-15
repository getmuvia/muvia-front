// A reader that ignores assetLibrary sees just A. There is no variant picker to swap models.
export function libraryLayer(): string {
  return `#usda 1.0
(
    defaultPrim = "Object"
    upAxis = "Y"
    metersPerUnit = 1
    customLayerData = {
        asset[] assetLibrary = [@A.usdz@, @B.usdz@]
    }
)
def "Object" (
    prepend references = @A.usdz@
)
{
}
`;
}
