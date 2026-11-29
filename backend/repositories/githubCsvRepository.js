const { parseCsv, serializeCsv } = require("./csvUtils");

class GithubCsvRepository {
  constructor({ token, owner, repo, branch, path }) {
    if (!token || !owner || !repo) {
      throw new Error("GitHub storage requires GITHUB_TOKEN, GITHUB_OWNER, and GITHUB_REPO");
    }
    this.token = token;
    this.owner = owner;
    this.repo = repo;
    this.branch = branch || "main";
    this.path = path || "data/employees.csv";
  }

  async request(relativePath, options = {}) {
    const response = await fetch(`https://api.github.com/repos/${this.owner}/${this.repo}/contents/${relativePath}`, {
      ...options,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${this.token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json",
        ...(options.headers || {})
      }
    });
    const body = await response.text();
    let data = {};
    if (body) {
      try { data = JSON.parse(body); } catch { data = { message: body }; }
    }
    if (!response.ok) {
      const error = new Error(data.message || "GitHub API request failed");
      error.status = response.status === 409 ? 409 : 502;
      throw error;
    }
    return data;
  }

  async findAll() {
    const data = await this.request(`${this.path}?ref=${encodeURIComponent(this.branch)}`);
    if (!data.content) throw new Error("CSV file content is unavailable");
    const text = Buffer.from(data.content.replace(/\n/g, ""), "base64").toString("utf8");
    return parseCsv(text);
  }

  async writeAll(employees) {
    const data = await this.request(`${this.path}?ref=${encodeURIComponent(this.branch)}`);
    if (!data.sha) throw new Error("Could not obtain the CSV file version");
    await this.request(this.path, {
      method: "PUT",
      body: JSON.stringify({
        message: "Update employee records",
        content: Buffer.from(serializeCsv(employees), "utf8").toString("base64"),
        sha: data.sha,
        branch: this.branch
      })
    });
  }
}

module.exports = GithubCsvRepository;
