import type {
  ActorId,
  AuthorizationBatchPort,
  AuthorizationPort,
  EffectiveAccess,
  EffectiveAccessBatchItem,
} from "@futrob/shared-kernel";

export interface GetEffectiveAccessBatchInput {
  readonly actorId: ActorId;
  readonly requests: readonly EffectiveAccessBatchItem[];
}

export class GetEffectiveAccessBatchUseCase {
  constructor(
    private readonly authorization: AuthorizationPort & Partial<AuthorizationBatchPort>,
  ) {}

  async execute(input: GetEffectiveAccessBatchInput): Promise<readonly EffectiveAccess[]> {
    if (input.requests.length === 0) return [];
    if (this.authorization.getEffectiveAccessBatch) {
      return this.authorization.getEffectiveAccessBatch(input);
    }
    return Promise.all(
      input.requests.map((item) =>
        this.authorization.getEffectiveAccess({
          actorId: input.actorId,
          scope: item.scope,
          permissions: item.permissions,
        }),
      ),
    );
  }
}
