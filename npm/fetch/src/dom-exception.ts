export class DOMException extends Error {
  constructor(message = "", name = "Error") {
    super(message);
    this.name = name;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}
