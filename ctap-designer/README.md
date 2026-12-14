# CTAP pipeline designer

Run `npm ci` and `npm start` in this directory, then open
<http://127.0.0.1:8000>. The standalone build is available in `dist/` after
`npm run build`. All assets are bundled locally.

- **Editor** opens on the canvas. Use **Contents** to jump to a segment, step set,
  or call. Click the function name to browse functions and parameter help.
  Select **Use function** to apply your choice or Escape to cancel. Press Escape in the
  editor to return to its Contents entry. On narrow screens Contents opens as a
  drawer. Each segment card shows its step sets, ordered calls,
  and configured arguments. Edit a value in place, use **Add parameter** for another
  override, or open **Arguments JSON** for a custom value. Collapse a step set to
  see more of the graph. **+ Add segment** prefers open space to the right,
  then looks for a spot that needs the least panning. The canvas keeps your zoom
  level and briefly highlights the new segment. Drag a segment by its title. Drag a saved checkpoint to a
  later segment, or choose its input in the segment header settings. Step header
  settings control checkpoint saving, step order, and branching. Each selected checkpoint creates
  a separate execution. Moving cards only changes the local layout.
- **Study** edits measurement rows, acquisition recipes, and shared EEG settings. Use JSON for custom fields or explicitly
  shaped MATLAB values. Resetting an override removes that field.
- **Review** shows instances and sources and previews the JSON design.
  The editor saves its draft in this browser. Download JSON for a portable
  copy. Open design accepts v1 design-only files whose instance topology it
  can reproduce and checks the round trip before replacing the current draft.

The initial example runs with the Python reference executor. Use
`ctapinputs resolve ctap-job.design.json -o ctap-job.json` for known cases.
For a deferred dataset, use
`ctapinputs bind ctap-job.design.json --root project=PATH -o ctap-job.json`.
Use **New design** to start with a CTAP load step, a deferred dataset and
the as-is EEG reference. Set the study's montage and reference as appropriate.

Run `npm test` and `npm run build` here.
