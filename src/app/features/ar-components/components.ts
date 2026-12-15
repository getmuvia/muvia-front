import { room, type PieceId } from '@features/quick-look-lab/touch';

// Reset the parent's USD transform on each component. Native gestures are up to the viewer.
function component(id: PieceId, x: number): string {
  return `    def Xform "${id}" (
        kind = "component"
        prepend apiSchemas = ["Preliminary_AnchoringAPI"]
        customData = {
            dictionary apple = {
                bool spatialEditable = 1
            }
        }
    )
    {
        uniform token preliminary:anchoring:type = "plane"
        uniform token preliminary:planeAnchoring:alignment = "horizontal"
        double3 xformOp:translate = (${x}, 0, 0)
        uniform token[] xformOpOrder = ["!resetXformStack!", "xformOp:translate"]
        def "Model" (prepend references = @${id}.usdz@) {}
    }`;
}

export function componentsLayer(separation: number): string {
  return room([
    component('A', -separation / 2),
    component('B', separation / 2),
  ].join('\n'), ' (kind = "assembly")');
}
