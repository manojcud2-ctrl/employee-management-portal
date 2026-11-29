const path = require("path");
const LocalCsvRepository = require("./localCsvRepository");
const GithubCsvRepository = require("./githubCsvRepository");

function createEmployeeRepository() {
  const storageType = (process.env.STORAGE_TYPE || "local").toLowerCase();
  if (storageType === "github") {
    return new GithubCsvRepository({
      token: process.env.GITHUB_TOKEN,
      owner: process.env.GITHUB_OWNER,
      repo: process.env.GITHUB_REPO,
      branch: process.env.GITHUB_BRANCH,
      path: process.env.GITHUB_CSV_PATH
    });
  }
  const filePath = process.env.DATA_FILE || path.join(__dirname, "..", "..", "data", "employees.csv");
  return new LocalCsvRepository(filePath);
}

module.exports = { createEmployeeRepository };
