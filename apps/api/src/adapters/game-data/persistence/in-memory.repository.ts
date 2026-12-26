import type {
  ProviderMatch,
  ProviderMatchRepository,
  GameDataProviderKey,
  RawObservationRepository,
  RawProviderObservation,
} from "@futrob/game-data";
import { externalReferenceKey } from "@futrob/game-data";
import { compareByTime } from "@futrob/shared-kernel";

const compareProviderMatchesByOccurredAt = compareByTime<ProviderMatch>(
  (candidate) => candidate.occurredAt,
);

export class InMemoryRawObservationRepository implements RawObservationRepository {
  readonly rows: RawProviderObservation[] = [];

  append(observation: RawProviderObservation): Promise<void> {
    const duplicate = this.rows.some(
      (row) =>
        row.providerKey === observation.providerKey &&
        row.resourceType === observation.resourceType &&
        row.externalResourceId === observation.externalResourceId &&
        row.payloadHash === observation.payloadHash,
    );
    if (!duplicate) {
      this.rows.push(observation);
    }
    return Promise.resolve();
  }

  async appendMany(observations: readonly RawProviderObservation[]): Promise<void> {
    for (const observation of observations) await this.append(observation);
  }
}

export class InMemoryProviderMatchRepository implements ProviderMatchRepository {
  private readonly byKey = new Map<string, ProviderMatch>();

  upsertMany(matches: readonly ProviderMatch[]): Promise<void> {
    for (const match of matches) {
      const key = externalReferenceKey({
        providerKey: match.provider.key,
        externalId: match.provider.externalMatchId,
      });
      this.byKey.set(key, match);
    }
    return Promise.resolve();
  }

  findByExternalId(input: {
    readonly providerKey: GameDataProviderKey;
    readonly externalMatchId: string;
  }): Promise<ProviderMatch | null> {
    const key = externalReferenceKey({
      providerKey: input.providerKey,
      externalId: input.externalMatchId,
    });
    return Promise.resolve(this.byKey.get(key) ?? null);
  }

  listBetweenClubs(input: {
    readonly providerKey: GameDataProviderKey;
    readonly homeExternalClubId: string;
    readonly awayExternalClubId: string;
    readonly from: Date;
    readonly to: Date;
  }): Promise<ProviderMatch[]> {
    const matches = [...this.byKey.values()]
      .filter(
        (match) =>
          match.provider.key === input.providerKey &&
          ((match.home.externalClubId === input.homeExternalClubId &&
            match.away.externalClubId === input.awayExternalClubId) ||
            (match.home.externalClubId === input.awayExternalClubId &&
              match.away.externalClubId === input.homeExternalClubId)) &&
          match.occurredAt >= input.from &&
          match.occurredAt <= input.to,
      )
      .sort(
        (left, right) =>
          compareProviderMatchesByOccurredAt(left, right) ||
          externalReferenceKey({
            providerKey: left.provider.key,
            externalId: left.provider.externalMatchId,
          }).localeCompare(
            externalReferenceKey({
              providerKey: right.provider.key,
              externalId: right.provider.externalMatchId,
            }),
          ),
      );
    return Promise.resolve(matches);
  }
}
