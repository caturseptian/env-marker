// Draws the toolbar icon for a label: a rounded square in the label color with the first
// letter of the label name. declarativeContent.SetIcon only accepts ImageData, not files.
import { textColorFor } from './rules.js';

export function drawIcon(label, size) {
  const canvas = new OffscreenCanvas(size, size);
  const context = canvas.getContext('2d');
  const radius = Math.round(size * 0.2);
  context.fillStyle = label.color;
  context.beginPath();
  context.roundRect(0, 0, size, size, radius);
  context.fill();
  const segments = new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(label.name);
  const first = segments[Symbol.iterator]().next().value;
  const letter = first === undefined ? '' : first.segment.toLocaleUpperCase();
  context.fillStyle = textColorFor(label.color);
  context.font = 'bold ' + Math.round(size * 0.72) + 'px system-ui, -apple-system, "Segoe UI", Arial, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(letter, size / 2, size / 2 + Math.round(size * 0.04));
  return context.getImageData(0, 0, size, size);
}
