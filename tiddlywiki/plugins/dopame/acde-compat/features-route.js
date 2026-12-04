/*\
title: $:/plugins/dopame/acde-compat/features-route.js
type: application/javascript
module-type: route
\*/
"use strict";
exports.methods = ["GET"];
exports.path = /^\/api\/dopame\/(export-markdown)$/;
exports.handler = function(request,response,state) {
    function json(status,value) {state.sendResponse(status,{"Content-Type":"application/json"},JSON.stringify(value));}
    try {
        var title = state.queryParameters.title;
        if(title !== undefined && typeof title !== "string") throw Object.assign(new Error("title must be a string"),{status:400});
        var markdown = require("$:/plugins/dopame/acde-compat/markdown.js").export(state.wiki,title);
        state.sendResponse(200,{"Content-Type":"text/markdown; charset=utf-8"},markdown);
    } catch(error) {json(error.status || 500,{error:error.message});}
};
