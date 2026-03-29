export abstract class Model {
  __tablename__: string
  id: string
  created_at?: number
  updated_at?: number

  protected constructor(id: string, tableName: string) {
    this.__tablename__ = tableName
    this.id = id
  }
}
