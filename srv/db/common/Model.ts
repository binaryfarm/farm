export abstract class Model {
  __tablename__: string

  protected constructor(tableName: string) {
    this.__tablename__ = tableName
  }
}
