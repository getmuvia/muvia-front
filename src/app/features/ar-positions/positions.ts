interface PositionLabels {
  readonly center: string;
  readonly forward: string;
  readonly back: string;
}

function piece(id: 'A' | 'B', x: number, labels: PositionLabels): string {
  const positions = [
    [labels.center, 0],
    [labels.forward, 0.6],
    [labels.back, -0.6],
  ] as const;
  const variants = positions.map(([label, z]) => `
        "${label}" {
            over "${id}" {
                double3 xformOp:translate = (${x}, 0, ${z})
            }
        }`).join('');

  return `    def Xform "${id}" (
        customData = {
            dictionary apple = {
                bool spatialEditable = 1
            }
        }
    )
    {
        uniform token[] xformOpOrder = ["xformOp:translate"]
        def "Model" (prepend references = @${id}.usdz@) {}
    }
    variantSet "${id}" = {${variants}
    }`;
}

// Each set only authors a translation on its own child. The two references stay loaded.
export function positionsLayer(separation: number, labels: PositionLabels): string {
  const initial = labels.center;
  return `#usda 1.0
(
    defaultPrim = "Room"
    upAxis = "Y"
    metersPerUnit = 1
)
def Xform "Room" (
    variants = {
        string A = "${initial}"
        string B = "${initial}"
    }
    prepend variantSets = ["A", "B"]
)
{
${piece('A', -separation / 2, labels)}
${piece('B', separation / 2, labels)}
}
`;
}
