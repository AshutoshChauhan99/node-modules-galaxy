# node_modules, the galaxy

<img src="cover.jpg" alt="A spiral galaxy made of node_modules files" width="320">

Every star is one file in a real `node_modules` folder. The lone green cluster outside the galaxy is the project's own code.

Download the code (green **Code** button, then **Download ZIP**), unzip it and open `index.html` in a browser. No install, no build.

## See your own project

You need Node.js. From this folder:

```bash
node scan.mjs /path/to/your/project
```

Then refresh the page. The scan only reads your project. It writes package names and file counts to `data.js` and nothing else. The buttons on the page only animate: they never touch your files.

By [@ashutoshchauhan.tech](https://www.instagram.com/ashutoshchauhan.tech/). Inter font: SIL Open Font License.
