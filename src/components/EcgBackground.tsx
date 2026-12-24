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
  // Sinal fisiológico real, um batimento a cada 240px: linha de base,
  // onda P (pequena e arredondada), segmento PR plano, complexo QRS
  // estreito e alto (Q pequena, R pontiaguda, S abaixo da base),
  // segmento ST plano e onda T arredondada, depois pausa até o
  // próximo batimento. Ritmo regular de ~71 bpm na varredura.
  let d = "M0 70";
  for (let i = 0; i < 6; i++) {
    const x = i * 240;
    d += ` H${x + 50} q10 -13 20 0 H${x + 92} l5 7 l8 -69 l8 82 l6 -20 H${x + 147} q14 -25 28 0 H${x + 240}`;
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
