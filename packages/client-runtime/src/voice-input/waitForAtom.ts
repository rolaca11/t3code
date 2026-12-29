import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import type * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";

export function waitForAtom<A, B extends A>(
  registry: AtomRegistry.AtomRegistry,
  atom: Atom.Atom<A>,
  accepts: (value: A) => value is B,
  signal: AbortSignal,
): Promise<B> {
  return Effect.runPromise(
    AtomRegistry.toStream(registry, atom).pipe(
      Stream.filter(accepts),
      Stream.runHead,
      Effect.map(Option.getOrThrow),
    ),
    { signal },
  );
}
