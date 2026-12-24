// Fundo ECG do conect.MED no estilo do vídeo de referência: um único
// traçado de monitor cardíaco, linha vermelha bem presente varrendo a
// tela sobre o fundo branco do site, com grade suave de papel de ECG,
// brilho na linha e desvanecimento à esquerda, como a varredura de um
// aparelho. Batimento fisiológico: onda P, complexo QRS estreito e
// alto, onda T e pausa. Só transform, reduced-motion estático.
function beatPath(): string {
  let d = "M0 90";
  for (let i = 0; i < 4; i++) {
    const x = i * 360;
    d += ` H${x + 100} q16 -22 34 0 H${x + 164} l9 16 l16 -104 l16 118 l12 -30 H${x + 258} q22 -34 46 0 H${x + 360}`;
  }
  return d;
}
const PATH = beatPath();
export default function EcgBackground() {
  return (
    <div aria-hidden className="ecg-background">
      <div className="ecg-trace ecg-trace-main">
        <div className="ecg-track">
          {[0, 1].map((copy) => (
            <svg key={copy} viewBox="0 0 1440 180" preserveAspectRatio="none" className="ecg-strip" aria-hidden>
              <path d={PATH} fill="none" stroke="#e11d2e" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            </svg>
          ))}
        </div>
        <span className="ecg-sweep-head" />
      </div>
    </div>
  );
}
