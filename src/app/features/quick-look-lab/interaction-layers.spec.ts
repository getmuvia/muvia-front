import { componentsLayer } from '@features/ar-components/components';
import { configLayer } from '@features/ar-config/config';
import { directLayer } from '@features/ar-direct/direct';
import { focusLayer } from '@features/ar-focus/focus';
import { defaultLayout, layoutLayer } from '@features/ar-layout/layout';
import { ringsLayer } from '@features/ar-rings/rings';
import { selectLayer } from '@features/ar-select/select';
import { tapLayer } from '@features/ar-tap/tap';

function behavior(layer: string, name: string) {
  return layer.split(`def Preliminary_Behavior "${name}"`)[1].split('def Preliminary_Behavior')[0];
}

describe('Quick Look interaction layers', () => {
  it('binds each pad button to its own piece with a relative transform', () => {
    const layer = tapLayer(1);
    const behaviors = layer.split('def Preliminary_Behavior ').slice(1);
    expect(behaviors).toHaveLength(10);
    for (const id of ['A', 'B']) {
      for (const name of ['Left', 'Right', 'Forward', 'Back', 'Turn']) {
        const behavior = behaviors.find(value => value.startsWith(`"${id}${name}"`));
        const path = name === 'Turn' ? `${id}/Heading` : id;
        expect(behavior).toContain(`rel affectedObjects = [</Room/Pad${id}/${name}>]`);
        expect(behavior).toContain(`rel affectedObjects = [</Room/${path}>]`);
        expect(behavior).toContain(`rel xformTarget = </Room/Step${name}>`);
        expect(behavior).toContain('uniform token type = "relative"');
      }
    }
  });

  it('mounts the controls under translation but outside the heading with both pads initially collapsed', () => {
    const layer = selectLayer(1, true);
    for (const id of ['A', 'B']) {
      const path = `/Room/${id}/Mount/Pad`;
      for (const name of ['Left', 'Right', 'Forward', 'Back', 'Turn', 'Close']) {
        expect(layer).toContain(`rel affectedObjects = [<${path}/${name}>]`);
      }
      expect(layer).toContain(`rel material:binding = <${path}/Finish>`);
      expect(layer).not.toContain(`/Room/${id}/Heading/Mount`);
    }
    expect(layer.match(/def Xform "Pad"\s*\{\s*float3 xformOp:scale = \(0\.001, 0\.001, 0\.001\)/g)).toHaveLength(2);
    expect(layer).not.toContain('SceneTransition');
    expect(layer).not.toContain('info:id = "Visibility"');
  });

  it('expands only the tapped control pad and closes it without moving either piece', () => {
    const layer = selectLayer(1, true);
    for (const [id, other] of [['A', 'B'], ['B', 'A']]) {
      const select = behavior(layer, `Select${id}`);
      expect(select).toContain(`rel affectedObjects = [</Room/${id}/Heading/Model/Frame>]`);
      expect(select.match(/type = "absolute"/g)).toHaveLength(2);
      const [open, close] = select.split('def Preliminary_Action "Collapsed"');
      expect(open).toContain(`[</Room/${id}/Mount/Pad>]`);
      expect(open).toContain(`rel xformTarget = </Room/${id}/Mount/Expanded>`);
      expect(close).toContain(`[</Room/${other}/Mount/Pad>]`);
      expect(close).toContain(`rel xformTarget = </Room/${other}/Mount/Collapsed>`);
      const dismiss = behavior(layer, `Close${id}`);
      expect(dismiss).toContain(`[</Room/${id}/Mount/Pad/Close>]`);
      expect(dismiss).toContain(`[</Room/${id}/Mount/Pad>]`);
      expect(dismiss).toContain(`rel xformTarget = </Room/${id}/Mount/Collapsed>`);
      expect(dismiss).not.toContain(`/Room/${other}/`);
      expect(layer.split(`@${id}.usdz@`)).toHaveLength(2);
    }
    expect(selectLayer(1.6, false)).not.toContain('/Model/Frame');
  });

  it('shares only the direction between two permanent model tap targets without arrows', () => {
    const labels = {
      direction: 'Tap_direction', left: 'Left', right: 'Right', forward: 'Forward', back: 'Back', turn: 'Rotate',
    };
    const layer = directLayer(1, true, labels);
    expect(layer).not.toContain('def Mesh');
    expect(layer.match(/def Preliminary_Behavior/g)).toHaveLength(2);
    expect(layer.match(/over "TapOffset"/g)).toHaveLength(5);
    expect(layer).toContain('string Tap_direction = "Forward"');
    expect(layer).toContain('float xformOp:rotateY = 15');
    for (const id of ['A', 'B']) {
      const tap = behavior(layer, `Tap${id}`);
      expect(tap).toContain(`[</Room/${id}/Heading/Model/Frame>]`);
      expect(tap).toContain(`[</Room/${id}>]`);
      expect(tap).toContain('rel xformTarget = </Room/TapOffset>');
      expect(tap).toContain('type = "relative"');
    }
    expect(directLayer(1.6, false, labels)).not.toContain('/Model/Frame');
  });

  it('resets inherited transforms on two anchored components within a single assembly', () => {
    const layer = componentsLayer(1);
    expect(layer).toContain('kind = "assembly"');
    expect(layer.match(/kind = "component"/g)).toHaveLength(2);
    expect(layer.match(/"!resetXformStack!", "xformOp:translate"/g)).toHaveLength(2);
    expect(layer.match(/bool spatialEditable = 1/g)).toHaveLength(2);
    expect(layer.match(/planeAnchoring:alignment = "horizontal"/g)).toHaveLength(2);
    expect(layer).not.toContain('Preliminary_Behavior');
  });

  it('binds each floor arc to its own piece and rotates only the model on direct tap', () => {
    const layer = ringsLayer(true);
    expect(layer.match(/def Mesh/g)).toHaveLength(8);
    for (const id of ['A', 'B']) {
      for (const name of ['Left', 'Right', 'Forward', 'Back']) {
        const move = behavior(layer, `${id}${name}`);
        expect(move).toContain(`[</Room/${id}/Ring/${name}>]`);
        expect(move).toContain(`[</Room/${id}>]`);
        expect(move).toContain(`rel xformTarget = </Room/Step${name}>`);
      }
      const turn = behavior(layer, `${id}Turn`);
      expect(turn).toContain(`[</Room/${id}/Heading/Model/Frame>]`);
      expect(turn).toContain(`[</Room/${id}/Heading>]`);
    }
    expect(ringsLayer(false)).not.toContain('/Model/Frame');
  });

  it('keeps the models outside the selector and uses a relative movement on the active item', () => {
    const layer = focusLayer(1.6, false, {
      piece: 'Piece', direction: 'Tap_direction', left: 'Left', right: 'Right',
      forward: 'Forward', back: 'Back',
    });
    const [base, variants] = layer.split('variantSet "Piece"');
    expect(base).toContain('@A.usdz@');
    expect(base).toContain('@B.usdz@');
    expect(variants).not.toContain('references');
    expect(variants).toContain('variantSet "Tap_direction"');
    expect(base).toContain('rel xformTarget = </Room/TapOffset>');
    expect(variants).not.toContain('rel triggers');
    expect(variants).not.toContain('rel actions');
    expect(variants.match(/over "MoveOnTap"/g)).toHaveLength(2);
    expect(variants.match(/double3 xformOp:translate =/g)).toHaveLength(4);
    for (const id of ['A', 'B']) {
      expect(variants).toContain(`rel affectedObjects = [</Room/${id}/Heading/Model>]`);
      expect(variants).toContain(`rel affectedObjects = [</Room/${id}>]`);
    }
  });

  it('uses separate position, rotation and visibility sets without switching asset references', () => {
    const layer = configLayer(1.6, {
      lateral: 'Side', depth: 'Depth', rotation: 'Rotation', visible: 'Visibility',
      show: 'Show', hide: 'Hide', left: 'Left', right: 'Right',
      back: 'Back', forward: 'Forward', center: 'Center',
    });
    for (const id of ['A', 'B']) {
      expect(layer.split(`@${id}.usdz@`)).toHaveLength(2);
      for (const axis of ['Side', 'Depth', 'Rotation', 'Visibility']) {
        expect(layer).toContain(`variantSet "${id}_${axis}"`);
      }
    }
    expect(layer).toContain('double3 xformOp:translate:base = (-0.8, 0, 0)');
    expect(layer).toContain('double3 xformOp:translate:x = (-1, 0, 0)');
    expect(layer).toContain('double3 xformOp:translate:z = (0, 0, 1)');
    expect(layer).toContain('float xformOp:rotateY = 330');
    expect(layer).toContain('token visibility = "invisible"');
  });

  it('writes a free layout in meters without modifying the other placement', () => {
    const [a, b] = defaultLayout(1);
    const initial = layoutLayer([a, b]);
    const moved = layoutLayer([{ x: 0.45, z: -1.2, yaw: -15 }, b]);
    expect(moved).toContain('double3 xformOp:translate = (0.45, 0, -1.2)');
    expect(moved).toContain('float xformOp:rotateY = -15');
    expect(moved.split('def Xform "B"')[1]).toEqual(initial.split('def Xform "B"')[1]);
  });
});
