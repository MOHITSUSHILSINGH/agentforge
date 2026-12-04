type ModelPricing = {
  model: string;
  inputCostPerMillion: number;
  outputCostPerMillion: number;
  currency: string;
};

type ModelCost = {
  inputCostPerMillion?: number;
  outputCostPerMillion?: number;
};

function getModelCosts(): Record<string, ModelCost> {
  const value = process.env.MODEL_COSTS_JSON;
  if (!value) {
    return {};
  }

  try {
    const parsed: unknown = JSON.parse(value);
    if (
      parsed !== null &&
      typeof parsed === "object" &&
      !Array.isArray(parsed)
    ) {
      return parsed as Record<string, ModelCost>;
    }
  } catch {
    console.warn("MODEL_COSTS_JSON is invalid; using zero-cost defaults.");
    return {};
  }

  console.warn("MODEL_COSTS_JSON must be an object; using zero-cost defaults.");
  return {};
}

export function getModelPricing(model: string): ModelPricing {
  const configured = getModelCosts()[model];

  return {
    model,
    inputCostPerMillion: configured?.inputCostPerMillion ?? 0,
    outputCostPerMillion: configured?.outputCostPerMillion ?? 0,
    currency: process.env.COST_CURRENCY || "USD",
  };
}
