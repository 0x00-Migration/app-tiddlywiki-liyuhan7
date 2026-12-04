/*\
title: $:/plugins/dopame/acde-compat/features-route.js
type: application/javascript
module-type: route
\*/
"use strict";
exports.methods = ["GET","POST"];
exports.path = /^\/api\/dopame\/(history(?:\/restore)?|export-markdown)$/;
exports.handler = function(request,response,state) {
    function json(status,value) {state.sendResponse(status,{"Content-Type":"application/json"},JSON.stringify(value));}
    try {
        var operation = state.params[0], history = require("$:/plugins/dopame/acde-compat/history.js"),
            title = state.queryParameters.title;
        if(title !== undefined && typeof title !== "string") throw Object.assign(new Error("title must be a string"),{status:400});
        if(operation === "history/restore" && request.method === "POST") {
            var args = JSON.parse(state.data);
            if(!args || typeof args !== "object") throw Object.assign(new Error("Expected restore arguments"),{status:400});
            var result = history.restore(state.wiki,args.title,args.revisionId);
            history.flush(error => error ? json(error.status || 500,{error:error.message}) : json(200,result));
        } else if(operation === "history" && request.method === "GET") {
            var groups = history.list(title);
            groups.forEach(group => group.versions.forEach(version => {version.characters = version.text.length;}));
            json(200,{groups:groups});
        } else if(operation === "export-markdown" && request.method === "GET") {
            var markdown = require("$:/plugins/dopame/acde-compat/markdown.js").export(state.wiki,title);
            state.sendResponse(200,{"Content-Type":"text/markdown; charset=utf-8"},markdown);
        } else json(405,{error:"Method not allowed"});
    } catch(error) {json(error.status || (error instanceof SyntaxError ? 400 : 500),{error:error.message});}
};
