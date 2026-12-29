// Leitor de código de barras para onde o navegador não traz um (iPhone, iPad e computador). Só é baixado quando a pessoa abre a câmera.
// Importa só os códigos de produto (EAN e UPC): a biblioteca inteira teria quatro vezes o tamanho.
import BarcodeFormat from '@zxing/library/esm/core/BarcodeFormat';
import BinaryBitmap from '@zxing/library/esm/core/BinaryBitmap';
import DecodeHintType from '@zxing/library/esm/core/DecodeHintType';
import HybridBinarizer from '@zxing/library/esm/core/common/HybridBinarizer';
import MultiFormatUPCEANReader from '@zxing/library/esm/core/oned/MultiFormatUPCEANReader';
import RGBLuminanceSource from '@zxing/library/esm/core/RGBLuminanceSource';

const dicas = new Map<DecodeHintType, unknown>([[DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E]], [DecodeHintType.TRY_HARDER, true]]);
const leitor = new MultiFormatUPCEANReader(dicas);

function lerCinza(cinza: Uint8ClampedArray, w: number, h: number): string | undefined {
  try { return leitor.decode(new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(cinza, w, h))), dicas).getText(); }
  catch { return undefined; }
  finally { leitor.reset(); }
}

/** Lê o código numa imagem RGBA, em pé ou deitado (lata e frasco); sem código, devolve undefined. */
export function lerPixels(d: Uint8ClampedArray, w: number, h: number): string | undefined {
  const cinza = new Uint8ClampedArray(w * h);
  for (let i = 0, p = 0; i < cinza.length; i++, p += 4) cinza[i] = (d[p] * 306 + d[p + 1] * 601 + d[p + 2] * 117) >> 10;
  const reto = lerCinza(cinza, w, h);
  if (reto) return reto;
  const girado = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) girado[x * h + (h - 1 - y)] = cinza[y * w + x];
  return lerCinza(girado, h, w);
}

let tela: HTMLCanvasElement | undefined;
/** Um quadro da câmera, reduzido para a leitura caber entre um quadro e outro. */
export function lerQuadro(v: HTMLVideoElement): string | undefined {
  if (!v.videoWidth) return undefined;
  tela ??= document.createElement('canvas');
  const k = Math.min(1, 960 / v.videoWidth);
  tela.width = Math.round(v.videoWidth * k); tela.height = Math.round(v.videoHeight * k);
  const c = tela.getContext('2d', { willReadFrequently: true })!;
  c.drawImage(v, 0, 0, tela.width, tela.height);
  const im = c.getImageData(0, 0, tela.width, tela.height);
  return lerPixels(im.data, im.width, im.height);
}
