import { showBidi, type CardBlock, type CardInline, type CardText } from "@prg/core";

function Inline({ content }: { content: readonly CardInline[] }) {
  return content.map(({ kind, text }, index) =>
    kind === "code" ? <code key={index}>{showBidi(text)}</code> : <span key={index}>{showBidi(text)}</span>,
  );
}

function Block({ block }: { block: CardBlock }) {
  if (block.kind === "code") {
    return (
      <pre tabIndex={0}>
        <code>{showBidi(block.text)}</code>
      </pre>
    );
  }
  if (block.kind === "paragraph") {
    return (
      <p>
        <Inline content={block.content} />
      </p>
    );
  }
  const List = block.ordered ? "ol" : "ul";
  return (
    <List>
      {block.items.map((item, index) => (
        <li key={index}>
          <Inline content={item} />
        </li>
      ))}
    </List>
  );
}

function Blocks({ heading, blocks, first = false }: { heading: string; blocks: readonly CardBlock[]; first?: boolean }) {
  return (
    <section className="card-text-section">
      <h5 tabIndex={first ? -1 : undefined}>{heading}</h5>
      {blocks.map((block, index) => (
        <Block key={index} block={block} />
      ))}
    </section>
  );
}

export function CardTextView({ text }: { text: CardText }) {
  return (
    <div className="card-text">
      <div className="card-text-story">
        <Blocks heading="Problem and solution" blocks={text.problem} first />
        <Blocks heading="Does not apply when" blocks={text.notWhen} />
        <Blocks heading="Check in this diff" blocks={text.check} />
      </div>
      <div className="card-text-apply">
        <section className="card-text-section">
          <h5>Question to apply</h5>
          <p>{showBidi(text.apply)}</p>
        </section>
        <section className="card-text-section">
          <h5>Points</h5>
          <ul>
            {text.points.map((point) => (
              <li key={point.id}>{showBidi(point.text)}</li>
            ))}
          </ul>
        </section>
        <section className="card-text-section">
          <h5>Sources</h5>
          <ul className="card-sources">
            {text.sources.map((source, index) => (
              <li key={index}>
                <a href={showBidi(source.url)} target="_blank" rel="noreferrer">
                  {showBidi(source.title)}
                </a>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
