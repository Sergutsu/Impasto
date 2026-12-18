export type Tool = 'brush' | 'knife' | 'eraser' | 'dropper' | 'hand';
export type BrushType = 'flat' | 'round' | 'fan' | 'knife';

export interface ReferenceImage {
  image: HTMLImageElement;
  src: string;
  name: string;
  isObjectUrl: boolean;
}

export interface PaintSettings {
  color: string;
  size: number;
  opacity: number;
  thickness: number;
  brushType: BrushType;
}
