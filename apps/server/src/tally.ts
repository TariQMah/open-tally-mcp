/** One Tally client per address, so that all requests go through one queue. */
import type { TallyAddress } from "@otm/shared";
import { TallyClient, TallyTransport, type SendOptions } from "@otm/tally";

export class CountingTransport extends TallyTransport {
  /** Goes up whenever a write is handed to the transport: "was anything sent?". */
  writes = 0;

  override send(xml: string, options: SendOptions = {}): Promise<string> {
    if (options.write) this.writes++;
    return super.send(xml, options);
  }
}

export interface TallyConnection {
  client: TallyClient;
  transport: CountingTransport;
}

export function tallyProvider(
  address: () => TallyAddress,
  timeoutMs?: number,
): () => TallyConnection {
  let current: (TallyConnection & { key: string }) | undefined;
  return () => {
    const { host, port } = address();
    const key = `${host}:${port}`;
    if (current?.key !== key) {
      const transport = new CountingTransport({
        host,
        port,
        ...(timeoutMs === undefined ? {} : { timeoutMs }),
      });
      current = { key, transport, client: new TallyClient(transport) };
    }
    return current;
  };
}
