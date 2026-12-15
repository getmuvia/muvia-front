import { directions, modelPath, type DirectionLabels, type PieceId } from '@features/quick-look-lab/touch';
import { tapLayer } from '@features/ar-tap/tap';

// Keep both furniture references outside the variants. Only the controls and tap target change.
function focus(id: PieceId, demo: boolean): string {
  const other = id === 'A' ? 'B' : 'A';
  return `        "${id}" {
            over "${id}" {
                over "Pad${id}" {
                    token visibility = "inherited"
                }
            }
            over "${other}" {
                over "Pad${other}" {
                    token visibility = "invisible"
                }
            }
            over "MoveOnTap"
            {
                over "Tap"
                {
                    rel affectedObjects = [<${modelPath(id, demo)}>]
                }
                over "Move"
                {
                    rel affectedObjects = [</Room/${id}>]
                }
            }
        }`;
}

export function focusLayer(separation: number, demo: boolean, labels: DirectionLabels & { piece: string }): string {
  const { piece, direction: axis, forward } = labels;
  return tapLayer(separation, {
    metadata: ` (
    variants = {
        string ${piece} = "A"
        string ${axis} = "${forward}"
    }
    prepend variantSets = ["${piece}", "${axis}"]
)`,
    content: `    def Preliminary_Behavior "MoveOnTap"
    {
        rel triggers = [<Tap>]
        rel actions = [<Move>]
        def Preliminary_Trigger "Tap"
        {
            uniform token info:id = "TapGesture"
        }
        def Preliminary_Action "Move"
        {
            uniform token info:id = "Transform"
            uniform token type = "relative"
            uniform double duration = 0.2
            uniform token easeType = "inout"
            rel xformTarget = </Room/TapOffset>
        }
    }
    variantSet "${piece}" = {
${focus('A', demo)}
${focus('B', demo)}
    }
${directions(labels)}`,
  });
}
