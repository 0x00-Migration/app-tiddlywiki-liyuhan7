/*\
title: $:/plugins/dopame/acde-compat/history.js
type: application/javascript
module-type: library
\*/
"use strict";
var fs = require("fs"), path = require("path"), crypto = require("crypto");

exports.isText = function(tiddler) {
    if(!tiddler || tiddler.fields.title.startsWith("$:/") || tiddler.hasField("draft.of")) return false;
    var type = tiddler.fields.type || "text/vnd.tiddlywiki";
    return type.startsWith("text/") || ["application/json","application/javascript","application/xml"].includes(type);
};
function directory(title) {
    var root = path.join($tw.dopameDataDir,"history");
    return title === undefined ? root : path.join(root,crypto.createHash("sha256").update(title).digest("hex"));
}
function versions(title) {
    var folder = directory(title);
    if(!fs.existsSync(folder)) return [];
    return fs.readdirSync(folder).filter(name => /^[a-f0-9]{64}\.json$/.test(name))
        .map(name => {
            try {return JSON.parse(fs.readFileSync(path.join(folder,name),"utf8"));}
            catch(error) {if(error.code !== "ENOENT") throw error; return null;}
        }).filter(Boolean)
        .sort((a,b) => b.savedAt.localeCompare(a.savedAt) || b.order.localeCompare(a.order));
}
exports.capture = function(tiddler,action) {
    if(!exports.isText(tiddler)) return;
    var fields = tiddler.getFieldStrings(), title = fields.title,
        folder = directory(title), revisionId = crypto.randomBytes(32).toString("hex"),
        record = {title:title, text:fields.text || "", tags:tiddler.fields.tags || [],
            type:fields.type || "text/vnd.tiddlywiki", created:fields.created || "", modified:fields.modified || "",
            fields:fields, action:action, savedAt:new Date().toISOString(), revisionId:revisionId,
            order:process.hrtime.bigint().toString().padStart(24,"0")};
    fs.mkdirSync(folder,{recursive:true});
    // Each revision is independent; readers never see a partially written JSON file.
    var temporary = path.join(folder,revisionId+".tmp");
    fs.writeFileSync(temporary,JSON.stringify(record),{flag:"wx"});
    fs.renameSync(temporary,path.join(folder,revisionId+".json"));
    versions(title).slice(20).forEach(record => {
        try {fs.unlinkSync(path.join(folder,record.revisionId+".json"));}
        catch(error) {if(error.code !== "ENOENT") throw error;}
    });
    return record;
};
exports.list = function(title) {
    if(title !== undefined) return [{title:title,versions:versions(title)}].filter(group => group.versions.length);
    var root = directory();
    if(!fs.existsSync(root)) return [];
    return fs.readdirSync(root).filter(name => /^[a-f0-9]{64}$/.test(name)).map(name => {
        var files = fs.readdirSync(path.join(root,name)).filter(file => /^[a-f0-9]{64}\.json$/.test(file));
        if(!files.length) return null;
        var first = JSON.parse(fs.readFileSync(path.join(root,name,files[0]),"utf8"));
        return {title:first.title,versions:versions(first.title)};
    }).filter(Boolean).sort((a,b) => b.versions[0].savedAt.localeCompare(a.versions[0].savedAt));
};
exports.restore = function(wiki,title,revisionId) {
    if(typeof title !== "string" || !title.trim() || title.startsWith("$:/") || typeof revisionId !== "string" || !/^[a-f0-9]{64}$/.test(revisionId)) {
        throw Object.assign(new Error("Invalid title or revision ID"),{status:400});
    }
    var record;
    try {record = JSON.parse(fs.readFileSync(path.join(directory(title),revisionId+".json"),"utf8"));}
    catch(error) {if(error.code === "ENOENT") error.status = 404; throw error;}
    if(record.title !== title || !exports.isText(new $tw.Tiddler(record.fields))) {
        throw Object.assign(new Error("Revision does not match this text tiddler"),{status:400});
    }
    var current = wiki.getTiddler(title);
    if(current && !exports.isText(current)) throw Object.assign(new Error("The current tiddler is not a text tiddler"),{status:409});
    exports.capture(current,"update");
    wiki.addTiddler(new $tw.Tiddler(record.fields));
    return {ok:true,title:title,revisionId:revisionId};
};
exports.flush = function(callback) {
    var deadline = Date.now()+12000;
    setTimeout(function check() {
        $tw.syncer.processTaskQueue();
        if(!$tw.syncer.isDirty() && !$tw.syncer.numTasksInProgress) return callback(null);
        if(Date.now()>deadline) return callback(Object.assign(new Error("Disk save timed out"),{status:503}));
        setTimeout(check,30);
    },30);
};
