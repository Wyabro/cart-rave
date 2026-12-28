// Kevin's three Chapter 2 replies, continued from the Chapter 1 performance.
// node scripts/cine/night-returning-voices.mjs <directory containing kevin.wav>
import { execFileSync } from "node:child_process";
import { join } from "node:path";

const master = join(process.argv[2] ?? ".diag-captures/returning", "kevin.wav");
const cuts = [
  ["UB02_KEVIN_01", .490, 1.670],
  ["UB03_KEVIN_01", 2.880, 4.090],
  ["UB10_KEVIN_01", 5.340, 6.360],
];

// Match the Chapter 1 voice bus and preserve the pauses inside each reply.
for (const [id, start, end] of cuts) {
  const filter = [
    `atrim=${start}:${end}`, "asetpts=PTS-STARTPTS", "aformat=channel_layouts=mono",
    "highpass=f=68", "loudnorm=I=-20:LRA=7:TP=-0.1", "aresample=48000",
    "alimiter=limit=0.698:attack=4:release=65:level=0:latency=1",
    "afade=t=in:d=0.007", "areverse", "afade=t=in:d=0.023", "areverse",
  ].join(",");
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", master, "-af", filter,
    "-ar", "48000", "-ac", "1", "-c:a", "libopus", "-b:a", "96k",
    join("public/sounds/cup", id + ".opus")]);
}
