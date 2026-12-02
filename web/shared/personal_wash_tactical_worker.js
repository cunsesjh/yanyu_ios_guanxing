/* Keep the synchronous shared search off the personal control thread. */
'use strict';
self.window = self;
importScripts('data.js','born_talent_data.js','battle_talent_data.js','life_hedao_data.js',
    'extra_attr_data.js','equip_data.js','kongfu_data.js','../role/role.js','wash_role_context.js',
    'sequence_rules.js','wash_route_engine.js','wash_search_core.js');

self.onmessage = ({data:{raw,ids,options}}) => {
    try {
        const result = WashSearchV2.search(raw,ids,options,{
            onProgress:progress => self.postMessage({progress}),
        });
        self.postMessage({result});
    } catch (error) {
        self.postMessage({error:error.message || String(error)});
    }
};
