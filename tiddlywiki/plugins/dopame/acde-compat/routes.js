/*\
title: $:/plugins/dopame/acde-compat/routes.js
type: application/javascript
module-type: route
\*/
"use strict";
var fs = require("fs"), path = require("path");
exports.methods = ["GET"];
exports.path = /^\/api\/dopame\/(stats|export|flush)$/;
exports.handler = function(request,response,state) {
    function reply(value) { state.sendResponse(200,{"Content-Type":"application/json"},JSON.stringify(value)); }
    if(state.params[0] === "flush") {
        var deadline = Date.now() + 10000;
        function check() {
            $tw.syncer.processTaskQueue();
            if(!$tw.syncer.isDirty() && !$tw.syncer.numTasksInProgress) return reply({ok:true});
            if(Date.now() > deadline) {
                state.sendResponse(503,{"Content-Type":"application/json"},JSON.stringify({error:"Disk save timed out"}));
                return;
            }
            setTimeout(check,50);
        }
        check();
        return;
    }
    var titles = state.wiki.filterTiddlers("[all[tiddlers]!is[system]!has[draft.of]]"),
        tiddlers = titles.map(function(title) { return state.wiki.getTiddler(title).getFieldStrings(); });
    if(state.params[0] === "export") return reply(tiddlers);
    var tags = new Set(), binary = 0, diskBytes = 0, diskFiles = 0;
    tiddlers.forEach(function(t) {
        $tw.utils.parseStringArray(t.tags || "").forEach(function(tag) {tags.add(tag);});
        if(($tw.config.contentTypeInfo[t.type] || {}).encoding === "base64") binary++;
    });
    function scan(dir) {
        fs.readdirSync(dir,{withFileTypes:true}).forEach(function(entry) {
            var file = path.join(dir,entry.name);
            if(entry.isDirectory()) scan(file);
            else if(entry.isFile()) {diskFiles++; diskBytes += fs.statSync(file).size;}
        });
    }
    scan(path.join($tw.dopameDataDir,"tiddlers"));
    reply({tiddlers:titles.length,tags:tags.size,binary:binary,diskFiles:diskFiles,diskBytes:diskBytes});
};
