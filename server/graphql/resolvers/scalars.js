import { GraphQLScalarType, Kind } from "graphql";

function parseAST(node, variables) {
  switch (node.kind) {
    case Kind.STRING:
    case Kind.BOOLEAN:
      return node.value;
    case Kind.INT:
      return parseInt(node.value, 10);
    case Kind.FLOAT:
      return parseFloat(node.value);
    case Kind.OBJECT: {
      const out = {};
      for (const field of node.fields) out[field.name.value] = parseAST(field.value, variables);
      return out;
    }
    case Kind.LIST:
      return node.values.map((v) => parseAST(v, variables));
    case Kind.NULL:
      return null;
    case Kind.VARIABLE:
      return variables ? variables[node.name.value] : undefined;
    case Kind.ENUM:
      return node.value;
    default:
      return undefined;
  }
}

export const jsonScalar = new GraphQLScalarType({
  name: "JSON",
  description: "Arbitrary JSON value (object, array, string, number, boolean or null).",
  serialize: (value) => value,
  parseValue: (value) => value,
  parseLiteral: (ast, variables) => parseAST(ast, variables),
});
