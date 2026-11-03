import Foundation
import FoundationModels

/// Why a JSON Schema text cannot become a `GenerationSchema`. Programmer errors: the pipeline
/// ships its schemas, so none of these is retried at runtime.
public enum SchemaBuildError: Error, Equatable, Sendable {
  case invalidJSON(String)
  case rootMustBeObject
  case unsupportedType(path: String, type: String)
  /// A keyword this builder cannot express (`pattern`, `minimum`, `additionalProperties: true`…).
  /// Rejected rather than dropped, so the answer never violates a constraint the caller wrote.
  case unsupportedKeyword(path: String, keyword: String)
  case missingItems(path: String)
  case emptyEnum(path: String)
  /// A `required` name with no entry in `properties`: an unconstrained value cannot be represented.
  case requiredWithoutProperty(path: String, name: String)
  case unknownReference(path: String, ref: String)
  /// An inlined definition (primitive, array or `$ref` alias) that reaches itself again while it
  /// is being inlined. Only a named definition (object or string enum) may refer to itself.
  case cyclicReference(path: String, name: String)
  /// The same name under both `$defs` and `definitions`; named schemas would collide.
  case duplicateDefinition(name: String)
}

/// Builds a `GenerationSchema` from a JSON Schema subset so the TypeScript side can describe
/// the shape it wants without a compile-time `@Generable` type.
///
/// Supported: `object` (`properties`, `required`, `description`, `additionalProperties: false`),
/// `string` (optional `enum`), `number`, `integer`, `boolean`, `array` (`items`, `minItems`,
/// `maxItems`), and `$ref` to an entry of `$defs` or `definitions` at the root. `title` and
/// `$comment` are allowed and ignored. Any other keyword throws `unsupportedKeyword`, and any
/// other type throws `unsupportedType`.
///
/// Property order matters to constrained decoding. `JSONSerialization` drops key order, so the
/// order is: the `required` list in its written order, then the remaining properties sorted by
/// name. Write `required` in the order the output should be generated.
///
/// A referenced definition becomes a named dependency when it is an object or a string enum, the
/// two shapes the framework names. A primitive or array definition is inlined at each reference.
public enum SchemaBuilder {
  public static func generationSchema(fromJSON json: String, rootName: String = "Root") throws -> GenerationSchema {
    let object = try parse(json)
    let built = try dynamicSchema(from: object, rootName: rootName)
    return try GenerationSchema(root: built.root, dependencies: built.dependencies)
  }

  public static func parse(_ json: String) throws -> [String: Any] {
    guard let data = json.data(using: .utf8) else { throw SchemaBuildError.invalidJSON("not UTF-8") }
    let parsed: Any
    do {
      parsed = try JSONSerialization.jsonObject(with: data)
    } catch {
      throw SchemaBuildError.invalidJSON(error.localizedDescription)
    }
    guard let object = parsed as? [String: Any] else { throw SchemaBuildError.rootMustBeObject }
    return object
  }

  public static func dynamicSchema(
    from object: [String: Any],
    rootName: String
  ) throws -> (root: DynamicGenerationSchema, dependencies: [DynamicGenerationSchema]) {
    guard typeName(of: object) == "object" else { throw SchemaBuildError.rootMustBeObject }
    let defs = (object["$defs"] as? [String: Any]) ?? [:]
    let definitions = (object["definitions"] as? [String: Any]) ?? [:]
    if let clash = Set(defs.keys).intersection(definitions.keys).sorted().first {
      throw SchemaBuildError.duplicateDefinition(name: clash)
    }
    var context = BuildContext(definitions: ["#/$defs/": defs, "#/definitions/": definitions])
    let root = try build(object, name: rootName, path: "#", isRoot: true, context: &context)
    return (root, context.dependencies)
  }

  // MARK: - Internals

  private struct BuildContext {
    /// Definitions by the `$ref` prefix that reaches them.
    let definitions: [String: [String: Any]]
    var dependencies: [DynamicGenerationSchema] = []
    var referenced: Set<String> = []
    /// Definitions being inlined right now, outermost first; a `$ref` back into one is a cycle.
    var inlining: Set<String> = []
  }

  private static let commonKeywords: Set<String> = ["type", "description", "title", "$comment"]
  private static let keywordsByType: [String: Set<String>] = [
    "object": ["properties", "required", "additionalProperties"],
    "string": ["enum"],
    "number": [],
    "integer": [],
    "boolean": [],
    "array": ["items", "minItems", "maxItems"],
  ]
  private static let rootOnlyKeywords: Set<String> = ["$defs", "definitions", "$schema", "$id"]

  private static func typeName(of node: [String: Any]) -> String? {
    if let type = node["type"] as? String { return type }
    if node["properties"] != nil { return "object" }
    if node["enum"] != nil { return "string" }
    return nil
  }

  /// Whether a definition of this shape becomes a named schema the framework can reference.
  private static func isNameable(_ node: [String: Any]) -> Bool {
    switch typeName(of: node) {
    case "object": return true
    case "string": return node["enum"] != nil
    default: return false
    }
  }

  private static func checkKeywords(_ node: [String: Any], type: String, path: String, isRoot: Bool) throws {
    var allowed = commonKeywords.union(keywordsByType[type] ?? [])
    if isRoot { allowed.formUnion(rootOnlyKeywords) }
    for keyword in node.keys.sorted() where !allowed.contains(keyword) {
      throw SchemaBuildError.unsupportedKeyword(path: path, keyword: keyword)
    }
    if type == "object", let additional = node["additionalProperties"], (additional as? Bool) != false {
      throw SchemaBuildError.unsupportedKeyword(path: path, keyword: "additionalProperties")
    }
  }

  private static func build(
    _ node: [String: Any],
    name: String,
    path: String,
    isRoot: Bool = false,
    context: inout BuildContext
  ) throws -> DynamicGenerationSchema {
    if let ref = node["$ref"] as? String {
      for keyword in node.keys.sorted() where keyword != "$ref" && !commonKeywords.contains(keyword) {
        throw SchemaBuildError.unsupportedKeyword(path: path, keyword: keyword)
      }
      return try reference(ref, name: name, path: path, context: &context)
    }
    let description = node["description"] as? String
    guard let type = typeName(of: node) else {
      throw SchemaBuildError.unsupportedType(path: path, type: "(none)")
    }
    guard keywordsByType[type] != nil else {
      throw SchemaBuildError.unsupportedType(path: path, type: type)
    }
    try checkKeywords(node, type: type, path: path, isRoot: isRoot)
    switch type {
    case "object":
      let properties = try orderedProperties(node, name: name, path: path, context: &context)
      return DynamicGenerationSchema(name: name, description: description, properties: properties)
    case "string":
      if let choices = node["enum"] {
        let values = (choices as? [Any] ?? []).compactMap { $0 as? String }
        guard !values.isEmpty else { throw SchemaBuildError.emptyEnum(path: path) }
        return DynamicGenerationSchema(name: name, description: description, anyOf: values)
      }
      return DynamicGenerationSchema(type: String.self)
    case "number":
      return DynamicGenerationSchema(type: Double.self)
    case "integer":
      return DynamicGenerationSchema(type: Int.self)
    case "boolean":
      return DynamicGenerationSchema(type: Bool.self)
    case "array":
      guard let items = node["items"] as? [String: Any] else { throw SchemaBuildError.missingItems(path: path) }
      let itemSchema = try build(items, name: name + "Item", path: path + "/items", context: &context)
      return DynamicGenerationSchema(
        arrayOf: itemSchema,
        minimumElements: node["minItems"] as? Int,
        maximumElements: node["maxItems"] as? Int
      )
    default:
      throw SchemaBuildError.unsupportedType(path: path, type: type)
    }
  }

  private static func orderedProperties(
    _ node: [String: Any],
    name: String,
    path: String,
    context: inout BuildContext
  ) throws -> [DynamicGenerationSchema.Property] {
    let properties = (node["properties"] as? [String: Any]) ?? [:]
    let required = ((node["required"] as? [Any]) ?? []).compactMap { $0 as? String }
    if let missing = required.first(where: { properties[$0] == nil }) {
      throw SchemaBuildError.requiredWithoutProperty(path: path, name: missing)
    }
    let ordered = required + properties.keys.filter { !required.contains($0) }.sorted()
    return try ordered.map { key in
      guard let child = properties[key] as? [String: Any] else {
        throw SchemaBuildError.unsupportedType(path: path + "/" + key, type: "(not an object)")
      }
      let schema = try build(child, name: name + key.prefix(1).uppercased() + key.dropFirst(), path: path + "/" + key, context: &context)
      return DynamicGenerationSchema.Property(
        name: key,
        description: child["description"] as? String,
        schema: schema,
        isOptional: !required.contains(key)
      )
    }
  }

  private static func reference(_ ref: String, name: String, path: String, context: inout BuildContext) throws -> DynamicGenerationSchema {
    guard let prefix = context.definitions.keys.first(where: { ref.hasPrefix($0) }),
          let table = context.definitions[prefix]
    else {
      throw SchemaBuildError.unknownReference(path: path, ref: ref)
    }
    let definitionName = String(ref.dropFirst(prefix.count))
    guard let definition = table[definitionName] as? [String: Any] else {
      throw SchemaBuildError.unknownReference(path: path, ref: ref)
    }
    let definitionPath = prefix.dropLast() + "/" + definitionName
    guard isNameable(definition) else {
      // A primitive or array definition has no name the framework can point at; inline it. Inlining
      // recurses, so a definition that reaches itself before it finishes is refused, not re-entered.
      guard !context.inlining.contains(definitionName) else {
        throw SchemaBuildError.cyclicReference(path: path, name: definitionName)
      }
      context.inlining.insert(definitionName)
      defer { context.inlining.remove(definitionName) }
      return try build(definition, name: name, path: String(definitionPath), context: &context)
    }
    if !context.referenced.contains(definitionName) {
      context.referenced.insert(definitionName)
      let built = try build(definition, name: definitionName, path: String(definitionPath), context: &context)
      context.dependencies.append(built)
    }
    return DynamicGenerationSchema(referenceTo: definitionName)
  }
}
