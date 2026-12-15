function anchor(id: 'A' | 'B', x: number): string {
  return `def Xform "${id}" (
    prepend apiSchemas = ["Preliminary_AnchoringAPI"]
)
{
    uniform token preliminary:anchoring:type = "plane"
    uniform token preliminary:planeAnchoring:alignment = "horizontal"
    def Xform "Placement"
    {
        double3 xformOp:translate = (${x}, 0, 0)
        uniform token[] xformOpOrder = ["xformOp:translate"]
        def "Model" (prepend references = @${id}.usdz@) {}
    }
}`;
}

// Both anchors are root prims. Nesting them under a shared transform defeats this trial.
export function anchorsLayer(separation: number): string {
  return `#usda 1.0
(
    upAxis = "Y"
    metersPerUnit = 1
)
${anchor('A', -separation / 2)}
${anchor('B', separation / 2)}
`;
}
