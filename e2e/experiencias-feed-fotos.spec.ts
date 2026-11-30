import {test,expect} from "@playwright/test";
import {clearExperienceFixtures,experienceActor,deleteExperienceActor,experienceRest,loginExperienceUser,EXPERIENCE_QA_PREFIX,setExperienceAudience} from "./support/experience-fixtures";
test.use({actionTimeout:20_000});
const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/a9sAAAAASUVORK5CYII=","base64");
async function upload(page:import("@playwright/test").Page) {
  const sheet=page.getByRole("dialog",{name:"Añadir foto",exact:true});
  // En dev el primer clic puede llegar antes de hidratar: reintenta hasta que abra la hoja.
  await expect(async()=>{await page.getByRole("button",{name:"Añadir foto",exact:true}).click();await expect(sheet).toBeVisible({timeout:3_000});}).toPass({timeout:60_000});
  await sheet.getByLabel("Imagen",{exact:true}).setInputFiles({name:"recuerdo.png",mimeType:"image/png",buffer:png});
  await expect(sheet.getByRole("img",{name:"Vista previa de la foto elegida",exact:true})).toBeVisible();
  await sheet.getByRole("button",{name:"Subir foto",exact:true}).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
}
// Caso real (2026-11-30): un recuerdo con 9 fotos salía en el feed con la ilustración genérica porque
// ninguna foto tenía permiso de perfil, y el post no admitía texto. Ahora las del creador nacen
// visibles y en la hoja se desmarcan las que se quieren dejar solo en el grupo.
test("sharing a memory lets the author pick its photos and text, and the feed card shows exactly those",async({page,browser},testInfo)=>{
  test.setTimeout(240_000);
  const actors=[] as Awaited<ReturnType<typeof experienceActor>>[],contexts=[] as Awaited<ReturnType<typeof browser.newContext>>[];
  try {
    actors.push(await experienceActor("Flufli",true));actors.push(await experienceActor("Visitante del feed",true));
    await clearExperienceFixtures(actors[0].id);await loginExperienceUser(page,actors[0]);
    await page.goto("/experiencias/nueva");await page.getByRole("textbox",{name:"Nombre *",exact:true}).fill(`${EXPERIENCE_QA_PREFIX}MIKU EXPO`);
    await page.getByRole("button",{name:"Guardar experiencia",exact:true}).click();await expect(page).toHaveURL(/\/experiencia\/[0-9a-f-]+$/);
    const id=page.url().split("/").at(-1)!;
    await upload(page);await upload(page);
    const photos=await (await experienceRest(`experience_photos?experience_id=eq.${id}&select=id,share_with_profile&order=created_at`)).json() as {id:string;share_with_profile:boolean}[];
    // Fotos del creador: nacen visibles donde se vea el recuerdo.
    expect(photos.map(p=>p.share_with_profile)).toEqual([true,true]);

    const sharing=await setExperienceAudience(page,"profile");
    await expect(sharing.getByText("Fotos que se verán",{exact:true})).toBeVisible();
    await expect(sharing.getByText("2 fotos elegidas",{exact:true})).toBeVisible();
    await sharing.getByRole("button",{name:"Mostrar tu foto 1 en la publicación",exact:true}).click();
    await expect(sharing.getByText("1 foto elegida",{exact:true})).toBeVisible();
    await sharing.getByRole("textbox",{name:"Texto de la publicación",exact:true}).fill("Qué noche");
    await page.setViewportSize({width:390,height:844});
    const sheetShot=testInfo.outputPath("hoja-compartir.png");await page.screenshot({path:sheetShot});await testInfo.attach("Hoja de compartir",{path:sheetShot,contentType:"image/png"});
    await sharing.getByRole("button",{name:"Compartir en el feed",exact:true}).click();
    await expect(sharing).not.toBeVisible();

    const posts=await (await experienceRest(`posts?anchor_type=eq.experience&anchor_id=eq.${id}&select=id,body`)).json() as {id:string;body:string}[];
    expect(posts).toEqual([{id:posts[0].id,body:"Qué noche"}]);
    const after=await (await experienceRest(`experience_photos?experience_id=eq.${id}&select=id,share_with_profile&order=created_at`)).json() as {id:string;share_with_profile:boolean}[];
    expect(after.map(p=>p.share_with_profile)).toEqual([false,true]);

    const visitor=await browser.newContext({viewport:{width:390,height:844}});contexts.push(visitor);const viewer=await visitor.newPage();await loginExperienceUser(viewer,actors[1]);
    await viewer.goto(`/post/${posts[0].id}`);
    await expect(viewer.getByText("Qué noche",{exact:true})).toBeVisible();
    const images=viewer.locator('article img[src*="/api/experience-photos/"]');
    await expect(images).toHaveCount(1);
    await expect(images.first()).toHaveAttribute("src",new RegExp(after[1].id));
    await expect.poll(()=>images.first().evaluate((image:HTMLImageElement)=>image.naturalWidth)).toBeGreaterThan(0);
    // El nombre del autor ocupa una sola línea en móvil (antes se partía letra a letra).
    const name=viewer.locator("article").getByRole("link",{name:actors[0].name,exact:true}).first();
    const box=await name.boundingBox();expect(box?.height??99).toBeLessThan(28);
    expect(await viewer.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    const feedShot=testInfo.outputPath("tarjeta-feed-movil.png");await viewer.screenshot({path:feedShot,fullPage:true});await testInfo.attach("Tarjeta del feed en móvil",{path:feedShot,contentType:"image/png"});
    // La foto abre el visor sin salir del feed; Esc lo cierra y el foco vuelve a la foto.
    const photoButton=viewer.locator("article").getByRole("button",{name:"Ver foto 1 de 1",exact:true});
    const photoViewer=viewer.getByRole("dialog",{name:`Fotos de ${EXPERIENCE_QA_PREFIX}MIKU EXPO`,exact:true});
    await expect(async()=>{await photoButton.click();await expect(photoViewer).toBeVisible({timeout:3_000});}).toPass({timeout:30_000});
    await expect(photoViewer.getByText("1 / 1",{exact:true})).toBeVisible();
    await expect(photoViewer.getByRole("button",{name:"Opciones",exact:true})).toHaveCount(0);
    await expect(viewer).toHaveURL(new RegExp(`/post/${posts[0].id}$`));
    const viewerShot=testInfo.outputPath("visor-feed-movil.png");await viewer.screenshot({path:viewerShot});await testInfo.attach("Visor desde el feed",{path:viewerShot,contentType:"image/png"});
    await viewer.keyboard.press("Escape");
    await expect(photoViewer).toHaveCount(0);
    await expect(photoButton).toBeFocused();

    // Perfil y hub usan la tarjeta del álbum: el mismo mosaico de fotos compartidas, pero toda la
    // tarjeta es un enlace al recuerdo y no abre el visor.
    const albumCard=async(target:import("@playwright/test").Page,path:string,name:string)=>{
      await target.goto(path);
      const card=target.getByRole("link").filter({has:target.getByRole("heading",{name:`${EXPERIENCE_QA_PREFIX}MIKU EXPO`,exact:true})});
      await expect(card).toHaveAttribute("href",`/experiencia/${id}`);
      const cardImages=card.locator('img[src*="/api/experience-photos/"]');
      await expect(cardImages).toHaveCount(1);
      await expect(cardImages.first()).toHaveAttribute("src",new RegExp(after[1].id));
      await expect(card.getByRole("button")).toHaveCount(0);
      const shot=testInfo.outputPath(`${name}.png`);await card.screenshot({path:shot});await testInfo.attach(name,{path:shot,contentType:"image/png"});
    };
    await albumCard(viewer,`/u/${actors[0].username}?tab=experiencias`,"tarjeta-perfil");
    await albumCard(page,"/experiencias","tarjeta-hub");

    // Detalle en escritorio visto desde fuera del grupo (caso real 2026-11-30): la creadora no muestra su
    // participación, así que no hay acompañantes visibles. Se nombra a la autora, no sale una caja vacía
    // y el único momento no repite el título de la portada.
    await viewer.setViewportSize({width:1440,height:900});
    await viewer.goto(`/experiencia/${id}`);
    await expect(viewer.getByRole("heading",{level:1,name:`${EXPERIENCE_QA_PREFIX}MIKU EXPO`,exact:true})).toBeVisible();
    await expect(viewer.getByRole("link",{name:`Recuerdo de ${actors[0].name}`,exact:true})).toHaveAttribute("href",`/u/${actors[0].username}`);
    await expect(viewer.getByRole("heading",{name:"Acompañantes",exact:true})).toHaveCount(0);
    await expect(viewer.getByText("Recuerdo personal",{exact:true})).toHaveCount(0);
    // Sus fotos son de la galería general y no tiene reseñas: no queda nada que contar bajo «El recuerdo».
    await expect(viewer.getByRole("heading",{level:2,name:"El recuerdo",exact:true})).toHaveCount(0);
    const desktopShot=testInfo.outputPath("detalle-visitante-1440.png");await viewer.screenshot({path:desktopShot,fullPage:true});await testInfo.attach("Detalle visto desde fuera, 1440 px",{path:desktopShot,contentType:"image/png"});
  } finally {for(const context of contexts)await context.close();for(const actor of actors){await clearExperienceFixtures(actor.id);await deleteExperienceActor(actor);}}
});
