const fs = require("fs");
const path = require("path");
const { parseCsv, serializeCsv } = require("./csvUtils");

class LocalCsvRepository {
  constructor(filePath) {
    this.filePath = path.resolve(filePath);
  }

  async findAll() {
    const text = await fs.promises.readFile(this.filePath, "utf8");
    return parseCsv(text);
  }

  async writeAll(employees) {
    const tempPath = `${this.filePath}.tmp`;
    await fs.promises.writeFile(tempPath, serializeCsv(employees), "utf8");
    await fs.promises.rename(tempPath, this.filePath);
  }
}

module.exports = LocalCsvRepository;
