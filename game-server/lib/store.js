/** A small JSON file, kept in memory and rewritten in full on each change. */

const fs = require('fs');
const path = require('path');

function createStore(dir, name, initial) {
  const file = path.join(dir, `${name}.json`);
  fs.mkdirSync(dir, { recursive: true });
  // An unreadable file must stop the server: starting empty would erase it on the next save.
  const data = fs.existsSync(file) ? { ...initial, ...JSON.parse(fs.readFileSync(file, 'utf8')) } : initial;
  let queue = Promise.resolve();

  return {
    data,
    save() {
      const run = async () => {
        await fs.promises.writeFile(`${file}.tmp`, JSON.stringify(data));
        await fs.promises.rename(`${file}.tmp`, file);
      };
      queue = queue.then(run, run);
      return queue;
    },
  };
}

module.exports = { createStore };
