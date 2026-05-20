interface JsonViewerProps {
  data: unknown;
  maxHeight?: string;
}

export default function JsonViewer({ data, maxHeight = '400px' }: JsonViewerProps) {
  return (
    <pre
      className="overflow-auto rounded-md border border-white/15 bg-black p-5 text-xs leading-relaxed text-zinc-200 shadow-inner"
      style={{ maxHeight }}
    >
      {JSON.stringify(data, null, 2)}
    </pre>
  );
}
