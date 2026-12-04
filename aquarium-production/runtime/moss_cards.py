"""Bake each authored moss shoot into its own oriented, relightable cutout."""
import bpy
import numpy as np
from materials import pbr, ramp_sample, source_albedo, texture


def unit(v):
    return v / max(np.linalg.norm(v), 1e-12)


def raster_shoot(points, normals, triangles, colors, basis, size):
    """Orthographic z-buffer in shoot-local coordinates. Atlas stores no lighting."""
    projected = points @ basis.T
    low, high = projected.min(axis=0), projected.max(axis=0)
    span = high[:2] - low[:2]
    pad = 2/size
    low[:2] -= span*pad
    high[:2] += span*pad
    xy = (projected[:,:2]-low[:2])/(high[:2]-low[:2])*(size-1)
    color = np.zeros((size,size,4), np.float32)
    color[:,:,:3] = colors.mean(axis=0)
    nm = np.zeros_like(color)
    nm[:] = (.5,.5,1,1)
    depth = np.full((size,size), -np.inf)
    for indices in triangles:
        p = xy[indices]
        lo = np.maximum(0, np.floor(p.min(axis=0)).astype(int))
        hi = np.minimum(size-1, np.ceil(p.max(axis=0)).astype(int))
        yy,xx = np.mgrid[lo[1]:hi[1]+1,lo[0]:hi[0]+1]
        a,b = p[1]-p[0],p[2]-p[0]
        area = a[0]*b[1]-a[1]*b[0]
        if abs(area)<1e-7:
            continue
        dx,dy = xx-p[0,0],yy-p[0,1]
        v,w = (dx*b[1]-dy*b[0])/area,(a[0]*dy-a[1]*dx)/area
        weights=np.stack((1-v-w,v,w),axis=-1)
        z=weights@projected[indices,2]
        keep=(weights.min(axis=2)>=0)&(z>=depth[yy,xx])
        if not keep.any():
            continue
        y,x = yy[keep],xx[keep]
        weights=weights[keep]
        depth[y,x]=z[keep]
        color[y,x,:3]=weights@colors[indices]
        color[y,x,3]=1
        n=(weights@normals[indices])@basis.T
        n*=np.where(n[:,2:3]<0,-1,1)
        n/=np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-8)
        nm[y,x,:3]=.5+.5*n
    corners=np.array([(low[0],low[1]),(high[0],low[1]),(high[0],high[1]),(low[0],high[1])])
    middle=(high[2]+low[2])/2
    return np.column_stack((corners,[middle]*4))@basis,color,nm


def build(source, directory):
    data=source.data
    data.calc_loop_triangles()
    points=np.array([v.co[:] for v in data.vertices])
    normals=np.array([v.normal[:] for v in data.vertices])
    age=np.array([v.value for v in data.attributes["shoot_age"].data])
    colors=ramp_sample(data.materials[1],age)
    # The authoring mesh starts with photographic tips, followed by 35 ordered
    # shoots. Discover the prefix from the material rather than vertex count.
    tips=[p for p in data.polygons if p.material_index==0]
    split=1+max(i for p in tips for i in p.vertices)
    body=points.shape[0]-split
    if body%35 or len(tips)==0:
        raise ValueError("Moss shoot layout changed; inspect the authoring prototype")
    length=body//35
    tri=np.array([tuple(t.vertices) for t in data.loop_triangles if t.material_index==1])
    cell=80
    size=cell*6
    rgba=np.zeros((size,size,4),np.float32)
    rgba[:,:,:3]=(.02,.09,.009)
    norm=np.empty_like(rgba)
    norm[:]=(.5,.5,1,1)
    coords=list(points[:split])
    faces=[tuple(p.vertices) for p in tips]
    uv=[[tuple(data.uv_layers.active.data[i].uv) for i in p.loop_indices] for p in tips]
    for j in range(35):
        start=split+j*length
        part=points[start:start+length]
        local_tri=tri[(tri[:,0]>=start)&(tri[:,0]<start+length)]-start
        if local_tri.min()<0 or local_tri.max()>=length:
            raise ValueError("A shoot crosses topology groups")
        # PCA gives the shoot height and lateral pencil of pinnae. Consistent
        # orientation keeps the normal map tangent basis aligned with the UVs.
        _,_,axes=np.linalg.svd(part-part.mean(axis=0),full_matrices=False)
        up=axes[0] if axes[0,2]>0 else -axes[0]
        right=axes[1]
        basis=np.array([right,up,unit(np.cross(right,up))])
        corners,tile,normal_tile=raster_shoot(part,normals[start:start+length],local_tri,
                                               colors[start:start+length],basis,cell)
        i=len(coords)
        coords.extend(corners)
        faces.append((i,i+1,i+2,i+3))
        x,y=(j%6)*cell,(j//6)*cell
        rgba[y:y+cell,x:x+cell]=tile
        norm[y:y+cell,x:x+cell]=normal_tile
        uv.append([((x+.5)/size,(y+.5)/size),((x+cell-.5)/size,(y+.5)/size),
                   ((x+cell-.5)/size,(y+cell-.5)/size),((x+.5)/size,(y+cell-.5)/size)])
    mesh=bpy.data.meshes.new("Moss tuft • shoot cards")
    mesh.from_pydata(coords,[],faces)
    mesh.update()
    mesh.materials.append(pbr("Moss photographic tips",
        source_albedo(data.materials[0],512,directory),.65,mask=True))
    mesh.materials.append(pbr("Moss foliage",texture(directory/"Moss-shoot-albedo.png",rgba),
        .59,normal=texture(directory/"Moss-shoot-normal.png",norm,False),mask=True))
    layer=mesh.uv_layers.new()
    for face,uvs in zip(mesh.polygons,uv):
        face.material_index=int(face.index>=len(tips))
        for loop,coord in zip(face.loop_indices,uvs):
            layer.data[loop].uv=coord
    return mesh

