export function voiceCenter(shot, elapsed) {
  const offset = elapsed - (shot.at ?? 0);
  return offset < 0 ? null : Math.round(offset * shot.voice.sampleRate);
}

export function shotAspect(width, height, previous) {
  return width > 0 && height > 0 ? width / height : previous;
}
