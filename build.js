const fs = require("node:fs");
const template = fs.readFileSync("template.html", "utf8");
const engine = fs.readFileSync("noa.js", "utf8");
fs.writeFileSync("NOA.html", template.replace("/*CORE*/", () => engine));
