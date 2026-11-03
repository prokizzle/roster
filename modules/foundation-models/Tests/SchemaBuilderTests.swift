import Foundation
import FoundationModels
import Testing

@testable import RosterFoundationModelsCore

private let weekSchema = """
{
  "type": "object",
  "description": "People mentioned in one week",
  "required": ["mentions"],
  "properties": {
    "mentions": {
      "type": "array",
      "minItems": 0,
      "maxItems": 12,
      "items": { "$ref": "#/$defs/Mention" }
    }
  },
  "$defs": {
    "Mention": {
      "type": "object",
      "required": ["label", "kind", "valence", "nicknames"],
      "properties": {
        "label": { "type": "string", "description": "The label the speaker uses" },
        "kind": { "type": "string", "enum": ["roster", "friend", "family", "other"] },
        "valence": { "type": "number" },
        "count": { "type": "integer" },
        "seenThisWeek": { "type": "boolean" },
        "nicknames": { "type": "array", "items": { "type": "string" }, "maxItems": 2 }
      }
    }
  }
}
"""

/// The schema the framework accepted, as the JSON it encodes to, so tests can assert on shape.
private func encodedSchema(_ json: String) throws -> String {
  let schema = try SchemaBuilder.generationSchema(fromJSON: json)
  let data = try JSONEncoder().encode(schema)
  return String(decoding: data, as: UTF8.self)
}

@Test func buildsTheWeekSchemaWithItsDefinition() throws {
  let encoded = try encodedSchema(weekSchema)
  #expect(encoded.contains("\"mentions\""))
  #expect(encoded.contains("\"Mention\""))
  #expect(encoded.contains("\"roster\""))
  #expect(encoded.contains("\"nicknames\""))
}

@Test func requiredOrderComesFirstThenTheRestSorted() throws {
  let built = try SchemaBuilder.dynamicSchema(
    from: SchemaBuilder.parse("""
    {"type":"object","required":["zeta","alpha"],"properties":{"alpha":{"type":"string"},"mid":{"type":"string"},"zeta":{"type":"string"},"beta":{"type":"string"}}}
    """),
    rootName: "Root"
  )
  let schema = try GenerationSchema(root: built.root, dependencies: built.dependencies)
  let encoded = try JSONSerialization.jsonObject(with: JSONEncoder().encode(schema)) as? [String: Any]
  #expect(encoded?["x-order"] as? [String] == ["zeta", "alpha", "beta", "mid"])
}

@Test func optionalPropertiesAreNotRequired() throws {
  let encoded = try encodedSchema("""
  {"type":"object","required":["a"],"properties":{"a":{"type":"string"},"b":{"type":"string"}}}
  """)
  #expect(encoded.contains("\"required\""))
  let required = encoded.range(of: "\"required\"")!
  let tail = encoded[required.upperBound...]
  #expect(tail.contains("\"a\""))
  #expect(!tail.prefix(while: { $0 != "]" }).contains("\"b\""))
}

@Test func rejectsANonObjectRoot() {
  #expect(throws: SchemaBuildError.rootMustBeObject) {
    try SchemaBuilder.generationSchema(fromJSON: "{\"type\":\"string\"}")
  }
  #expect(throws: SchemaBuildError.rootMustBeObject) {
    try SchemaBuilder.generationSchema(fromJSON: "[1,2]")
  }
}

@Test func rejectsInvalidJSON() {
  #expect(throws: SchemaBuildError.self) {
    try SchemaBuilder.generationSchema(fromJSON: "{not json")
  }
}

@Test func rejectsUnsupportedTypesWithTheirPath() {
  #expect(throws: SchemaBuildError.unsupportedType(path: "#/when", type: "null")) {
    try SchemaBuilder.generationSchema(fromJSON: """
    {"type":"object","properties":{"when":{"type":"null"}}}
    """)
  }
}

@Test func rejectsArraysWithoutItems() {
  #expect(throws: SchemaBuildError.missingItems(path: "#/tags")) {
    try SchemaBuilder.generationSchema(fromJSON: """
    {"type":"object","properties":{"tags":{"type":"array"}}}
    """)
  }
}

@Test func rejectsEmptyEnums() {
  #expect(throws: SchemaBuildError.emptyEnum(path: "#/kind")) {
    try SchemaBuilder.generationSchema(fromJSON: """
    {"type":"object","properties":{"kind":{"type":"string","enum":[]}}}
    """)
  }
}

@Test func rejectsReferencesToUnknownDefinitions() {
  #expect(throws: SchemaBuildError.unknownReference(path: "#/m", ref: "#/$defs/Nope")) {
    try SchemaBuilder.generationSchema(fromJSON: """
    {"type":"object","properties":{"m":{"$ref":"#/$defs/Nope"}},"$defs":{}}
    """)
  }
}

@Test func aDefinitionReferencedTwiceIsBuiltOnce() throws {
  let built = try SchemaBuilder.dynamicSchema(
    from: SchemaBuilder.parse("""
    {"type":"object","properties":{"a":{"$ref":"#/$defs/P"},"b":{"$ref":"#/$defs/P"}},"$defs":{"P":{"type":"object","properties":{"x":{"type":"string"}}}}}
    """),
    rootName: "Root"
  )
  #expect(built.dependencies.count == 1)
}

// Review follow-ups on #1349.

@Test func rejectsKeywordsItCannotExpress() {
  #expect(throws: SchemaBuildError.unsupportedKeyword(path: "#/code", keyword: "pattern")) {
    try SchemaBuilder.generationSchema(fromJSON: """
    {"type":"object","properties":{"code":{"type":"string","pattern":"^[a-z]+$"}}}
    """)
  }
  #expect(throws: SchemaBuildError.unsupportedKeyword(path: "#/n", keyword: "minimum")) {
    try SchemaBuilder.generationSchema(fromJSON: """
    {"type":"object","properties":{"n":{"type":"integer","minimum":1}}}
    """)
  }
  #expect(throws: SchemaBuildError.unsupportedKeyword(path: "#", keyword: "additionalProperties")) {
    try SchemaBuilder.generationSchema(fromJSON: """
    {"type":"object","additionalProperties":true,"properties":{"a":{"type":"string"}}}
    """)
  }
}

@Test func allowsTitleCommentAndClosedObjects() throws {
  _ = try SchemaBuilder.generationSchema(fromJSON: """
  {"$schema":"https://json-schema.org/draft/2020-12/schema","title":"Week","$comment":"x","type":"object","additionalProperties":false,"properties":{"a":{"type":"string","title":"A"}}}
  """)
}

@Test func rejectsARequiredNameWithoutAProperty() {
  #expect(throws: SchemaBuildError.requiredWithoutProperty(path: "#", name: "b")) {
    try SchemaBuilder.generationSchema(fromJSON: """
    {"type":"object","properties":{"a":{"type":"string"}},"required":["a","b"]}
    """)
  }
}

@Test func resolvesEachReferencePrefixAgainstItsOwnTable() throws {
  let built = try SchemaBuilder.dynamicSchema(
    from: SchemaBuilder.parse("""
    {"type":"object","properties":{"a":{"$ref":"#/$defs/P"},"b":{"$ref":"#/definitions/Q"}},
     "$defs":{"P":{"type":"object","properties":{"x":{"type":"string"}}}},
     "definitions":{"Q":{"type":"object","properties":{"y":{"type":"string"}}}}}
    """),
    rootName: "Root"
  )
  #expect(built.dependencies.count == 2)
  #expect(throws: SchemaBuildError.unknownReference(path: "#/a", ref: "#/definitions/P")) {
    try SchemaBuilder.generationSchema(fromJSON: """
    {"type":"object","properties":{"a":{"$ref":"#/definitions/P"}},"$defs":{"P":{"type":"object","properties":{}}}}
    """)
  }
}

@Test func rejectsTheSameNameInBothDefinitionTables() {
  #expect(throws: SchemaBuildError.duplicateDefinition(name: "P")) {
    try SchemaBuilder.generationSchema(fromJSON: """
    {"type":"object","properties":{},"$defs":{"P":{"type":"string"}},"definitions":{"P":{"type":"string"}}}
    """)
  }
}

@Test func inlinesPrimitiveAndArrayDefinitions() throws {
  let built = try SchemaBuilder.dynamicSchema(
    from: SchemaBuilder.parse("""
    {"type":"object","required":["label","tags"],"properties":{"label":{"$ref":"#/$defs/Label"},"tags":{"$ref":"#/$defs/Tags"}},
     "$defs":{"Label":{"type":"string"},"Tags":{"type":"array","items":{"type":"string"},"maxItems":3}}}
    """),
    rootName: "Root"
  )
  #expect(built.dependencies.isEmpty)
  let schema = try GenerationSchema(root: built.root, dependencies: built.dependencies)
  let encoded = String(decoding: try JSONEncoder().encode(schema), as: UTF8.self)
  #expect(encoded.contains("\"label\""))
  #expect(encoded.contains("\"tags\""))
}

@Test func aStringEnumDefinitionIsANamedDependency() throws {
  let built = try SchemaBuilder.dynamicSchema(
    from: SchemaBuilder.parse("""
    {"type":"object","properties":{"kind":{"$ref":"#/$defs/Kind"}},"$defs":{"Kind":{"type":"string","enum":["roster","friend"]}}}
    """),
    rootName: "Root"
  )
  #expect(built.dependencies.count == 1)
}

@Test func rejectsAnInlinedDefinitionThatReferencesItself() {
  #expect(throws: SchemaBuildError.cyclicReference(path: "#/$defs/List/items", name: "List")) {
    try SchemaBuilder.generationSchema(fromJSON: """
    {"type":"object","properties":{"l":{"$ref":"#/$defs/List"}},
     "$defs":{"List":{"type":"array","items":{"$ref":"#/$defs/List"}}}}
    """)
  }
}

@Test func rejectsReferenceAliasesThatFormACycle() {
  #expect(throws: SchemaBuildError.cyclicReference(path: "#/$defs/B", name: "A")) {
    try SchemaBuilder.generationSchema(fromJSON: """
    {"type":"object","properties":{"a":{"$ref":"#/$defs/A"}},
     "$defs":{"A":{"$ref":"#/$defs/B"},"B":{"$ref":"#/$defs/A"}}}
    """)
  }
}

@Test func aNamedDefinitionMayReferenceItself() throws {
  let built = try SchemaBuilder.dynamicSchema(
    from: SchemaBuilder.parse("""
    {"type":"object","properties":{"root":{"$ref":"#/$defs/Node"}},
     "$defs":{"Node":{"type":"object","properties":{"child":{"$ref":"#/$defs/Node"}}}}}
    """),
    rootName: "Root"
  )
  #expect(built.dependencies.count == 1)
}
