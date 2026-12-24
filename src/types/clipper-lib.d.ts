/** The parts of clipper-lib (polygon joining and thickening) that src/lib/nameNecklaceOutlines.ts uses. */
declare module "clipper-lib" {
  export type IntPoint = { X: number; Y: number };
  export type Path = IntPoint[];
  export type Paths = Path[];
  export const PolyType: { ptSubject: number; ptClip: number };
  export const ClipType: { ctUnion: number; ctIntersection: number };
  export const PolyFillType: { pftNonZero: number };
  export const JoinType: { jtRound: number };
  export const EndType: { etClosedPolygon: number };
  export class Clipper {
    AddPaths(paths: Paths, type: number, closed: boolean): boolean;
    Execute(type: number, solution: Paths, subjectFill: number, clipFill: number): boolean;
    static CleanPolygons(paths: Paths, distance: number): Paths;
    static Area(path: Path): number;
    static Orientation(path: Path): boolean;
  }
  export class ClipperOffset {
    constructor(miterLimit?: number, arcTolerance?: number);
    AddPaths(paths: Paths, join: number, end: number): void;
    Execute(solution: Paths, delta: number): void;
  }
}
