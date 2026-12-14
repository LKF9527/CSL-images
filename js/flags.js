/* flag-icons 7.3.2 — https://github.com/lipis/flag-icons
   The offline 4:3 images below were converted from the original vectors to lossless WebP.
The MIT License (MIT)

Copyright (c) 2013 Panayiotis Lipiridis

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies
of the Software, and to permit persons to whom the Software is furnished to do
so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
(() => {
  "use strict";
  const records = JSON.parse(document.getElementById('flag-data').textContent);
  const aliases = {ENG:"GB-ENG",SCO:"GB-SCT",WAL:"GB-WLS",NIR:"GB-NIR"};
  function key(code) {
    const clean = typeof code === "string" ? code.trim().toUpperCase() : "";
    return Object.hasOwn(aliases,clean) ? aliases[clean] : clean;
  }
  const list = Object.freeze(Object.entries(records).map(([code,[name]]) => Object.freeze({code,name})));
  function name(code) {
    const normal = key(code);
    return Object.hasOwn(records,normal) ? records[normal][0] : "";
  }
  function svg(code) {
    const normal = key(code);
    if (!Object.hasOwn(records,normal)) return "";
    const image = window.SiteFiles.resolve(records[normal][1]);
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120" preserveAspectRatio="none" aria-hidden="true" focusable="false"><image width="160" height="120" href="'+image+'"/></svg>';
  }
  window.LineupFlags = Object.freeze({list,svg,name});
})();
