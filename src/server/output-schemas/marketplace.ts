import { anyValue, arrayOf, bool, date, int, nullable, num, obj, str, type JsonSchema } from "./helpers.js";

const release = nullable(str("The published release that serves new calls, as provider/capability@rN."));
const priceCents = int("Price of one charged call, in US cents.");

/** MarketplaceCallDto, plus `nextRowOffset`, which the tools add when they return only some of the rows. */
const call = obj(
  {
    id: str("The call id, for get_marketplace_call."),
    provider: str(),
    capability: str(),
    options: anyValue("The inputs the call ran with, defaults included, by name."),
    priceCents,
    status: str("Running, Succeeded, Failed or TimedOut."),
    data: anyValue("The rows: an array for one table, or each table's rows under its name. Null while the call runs."),
    rowsReturned: nullable(int("Rows with data in the whole result, not only this page. With several tables, the largest table's count. Rows of error text are not counted.")),
    error: nullable(str("Why the call failed or timed out.")),
    created: date(),
    completed: nullable(date()),
    chargedCents: int("What the organization paid for this call: 0 unless it succeeded with at least one row."),
    release: nullable(str("The release that served the call, as provider/capability@rN.")),
    releaseWithdrawn: bool("True when that release was withdrawn after the call was accepted."),
    nextRowOffset: int("Present when more rows remain: the rowOffset of the next page."),
  },
  {
    optional: ["options", "data", "rowsReturned", "error", "completed", "release", "releaseWithdrawn", "nextRowOffset"],
  }
);

const input = obj(
  {
    name: str(),
    type: str("string, integer, number or boolean."),
    required: bool(),
    description: nullable(str()),
    example: nullable(str("Illustrative only: never used when the input is left out.")),
    default: nullable(str("The value used when the input is left out.")),
  },
  { optional: ["description", "example", "default"] }
);

/**
 * Output schema of each Marketplace tool, by tool name. A run and a later read of it share the call
 * shape, so a client reads the result the same way whether the run ended within the response or not.
 */
export const marketplaceOutputSchemas: Record<string, JsonSchema> = {
  search_marketplace: arrayOf(
    obj(
      {
        provider: str("The provider key."),
        providerName: str(),
        capability: str("The capability key."),
        capabilityName: str(),
        category: str(),
        priceCents,
        score: num("How well the capability matches the query; higher is better."),
        release,
      },
      { optional: ["release"] }
    ),
    "The matching capabilities, best first."
  ),
  list_marketplace_providers: arrayOf(
    obj(
      {
        slug: str("The provider key."),
        name: str(),
        domain: nullable(str()),
        category: str(),
        description: nullable(str()),
        priceMinCents: int(),
        priceMaxCents: int(),
        capabilities: arrayOf(
          obj({ key: str("The capability key."), name: str(), priceCents, release }, { optional: ["release"] })
        ),
      },
      { optional: ["domain", "description"] }
    )
  ),
  get_marketplace_provider: obj(
    {
      slug: str("The provider key."),
      name: str(),
      domain: nullable(str()),
      category: str(),
      categories: arrayOf(str()),
      description: nullable(str()),
      isOfficial: bool(),
      status: str("Live or Preview."),
      priceMinCents: int(),
      priceMaxCents: int(),
      created: date(),
      capabilities: arrayOf(
        obj(
          {
            key: str("The capability key."),
            name: str(),
            description: nullable(str()),
            priceCents,
            inputs: arrayOf(input),
            sampleResponse: anyValue("Up to 3 rows per table of a sample result."),
            status: str("Live or Preview."),
            release,
            output: anyValue("The output tables, with each column's type and whether it is required."),
          },
          { optional: ["description", "sampleResponse", "release", "output"] }
        )
      ),
    },
    { optional: ["domain", "categories", "description", "isOfficial", "created"] }
  ),
  run_marketplace_capability: obj(
    {
      done: bool("True once the run has ended, whatever its status. While false it keeps running."),
      idempotencyKey: str("Identifies this call: sending it again with the same request returns the same call."),
      message: str("How to get the result, or the rest of the rows, when this result does not hold all of it."),
      call,
    },
    { optional: ["message", "call"] }
  ),
  get_marketplace_call: call,
};
