import test from "node:test";
import assert from "node:assert/strict";
import * as pc from "playcanvas";
import {boundedResidenceDirectionalRows,createResidenceShadowOnlyCaster,destroyResidenceShadowOnlyCaster,RESIDENCE_DIRECT_SHADOW_LIMIT,RESIDENCE_DIRECT_SHADOW_TRIANGLES,type ThemedWorldSource,type ThemedWorldProp} from "../src/themed-world-scene.ts";
const prop=(id:string):ThemedWorldProp=>({id,art:{family:"residence",kind:"travel-trunk",variant:0},x:2,y:.35,z:3,yaw:0});
const one=prop("home/FLOOR/0/ROOM/1/trunk"),two=prop("home/FLOOR/0/ROOM/1/stool"),three=prop("home/FLOOR/0/ROOM/1/table"),foreign=prop("different/FLOOR/0/trunk");
const source:ThemedWorldSource={id:"residence/home",serial:3,residenceLightRoom:"home/FLOOR/0/ROOM/1",props:[one,two,three]};
const visible=[{row:one,triangles:304},{row:two,triangles:300},{row:three,triangles:280},{row:foreign,triangles:240}];
test("select at most two existing owner shadow rows, preserve request order and 650 triangle cost",()=>{
 assert.equal(RESIDENCE_DIRECT_SHADOW_LIMIT,2);assert.equal(RESIDENCE_DIRECT_SHADOW_TRIANGLES,650);
 assert.deepEqual(boundedResidenceDirectionalRows(source,source,visible,[two.id,one.id,three.id,foreign.id]),[visible[1],visible[0]]);
 assert.deepEqual(boundedResidenceDirectionalRows(source,source,[{row:one,triangles:400},{row:two,triangles:300}], [one.id,two.id]),[{row:one,triangles:400}]);
 assert.deepEqual(boundedResidenceDirectionalRows(source,{...source},visible,[one.id]),[]);
 assert.deepEqual(boundedResidenceDirectionalRows(source,source,[{row:{...one},triangles:304}], [one.id]),[]);
 assert.deepEqual(boundedResidenceDirectionalRows(source,source,[...visible,{row:one,triangles:304}], [one.id]),[]);
 assert.deepEqual(boundedResidenceDirectionalRows(source,source,visible,[foreign.id]),[]);
 assert.deepEqual(boundedResidenceDirectionalRows(source,source,visible,[]),[]);
});
test("actual PlayCanvas shadow caster registration shares mesh, stays out of color list, removes without destroying main mesh",()=>{
 const layer=new pc.Layer({name:"test world"}),parent=new pc.GraphNode("parent"),mesh=new pc.Mesh(undefined as never),material=new pc.StandardMaterial(),normalNode=new pc.GraphNode("normal");parent.addChild(normalNode);
 const normal=new pc.MeshInstance(mesh,material,normalNode);layer.addMeshInstances([normal],true);
 const caster=createResidenceShadowOnlyCaster(layer,mesh,material,parent);
 assert(caster.instance.mesh===normal.mesh);assert(caster.instance.material===normal.material);
 assert(layer.shadowCasters.includes(caster.instance));assert(!layer.meshInstances.includes(caster.instance));assert(layer.meshInstances.includes(normal));assert.equal(mesh.refCount,2);
 destroyResidenceShadowOnlyCaster(layer,caster);assert(!layer.shadowCasters.includes(caster.instance));assert(layer.meshInstances.includes(normal));assert(normal.mesh===mesh);assert.equal(mesh.refCount,1);
 layer.removeMeshInstances([normal],true);normal.destroy();normalNode.destroy();material.destroy();parent.destroy();
});
