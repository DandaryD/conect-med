// Fundo ECG do conect.MED: linha de batimento cardíaco em vermelho,
// como a de um monitor, rolando atrás de todo o conteúdo sem trocar o
// fundo do site (a camada é transparente e fica acima do fundo atual,
// abaixo dos textos e cartões). Três traçados em alturas diferentes —
// o central mais presente, os outros bem suaves — só com transform
// (compositor), pausando em prefers-reduced-motion, onde vira uma linha
// estática e discreta. Não captura clique nem leitura de tela.

// Um batimento completo (onda P, complexo QRS e onda T) a cada 360px,
// repetido 4x por faixa de 1440px; duas faixas lado a lado permitem o
// loop contínuo deslocando -50% sem salto visível.
function beatPath(): string {
  let d = "M0 60";
  for (let i = 0; i < 4; i++) {
    const x = i * 360;
    d += ` H${x + 105} q16 -20 32 0 H${x + 168} l10 14 l15 -76 l15 88 l11 -26 H${x + 262} q20 -28 42 0 H${x + 360}`;
  }
  return d;
}

const PATH = beatPath();

function Trace({ className }: { className: string }) {
  return (
    <div aria-hidden className={`ecg-trace ${className}`}>
      <div className="ecg-track">
        {[0, 1].map((copy) => (
          <svg
            key={copy}
            viewBox="0 0 1440 120"
            preserveAspectRatio="none"
            className="ecg-strip"
            aria-hidden
          >
            <path
              d={PATH}
              fill="none"
              stroke="#e11d2e"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        ))}
      </div>
    </div>
  );
}

export default function EcgBackground() {
  return (
    <div aria-hidden className="ecg-background">
      <Trace className="ecg-trace-top" />
      <Trace className="ecg-trace-main" />
      <Trace className="ecg-trace-bottom" />
    </div>
  );
}
