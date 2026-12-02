'use client';

import { authFetch } from '@/lib/auth-fetch';
import { useEffect, useState } from 'react';
import {  useRouter , useParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useFirestore, useDoc, useCollection, useMemoFirebase, useUserProfile } from '@/firebase';
import { doc, updateDoc, collection } from 'firebase/firestore';
import type { UserProfile } from '@/firebase';
import type { ServiceWithId } from '@/app/services/page';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError } from '@/firebase/errors';
import { useToast } from '@/hooks/use-toast';

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, FormDescription } from '@/components/ui/form';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Loader2, ArrowLeft, Upload, User } from 'lucide-react';
import Link from 'next/link';
import { Label } from '@/components/ui/label';

const formSchema = z.object({
  name: z.string().min(2, { message: 'O nome é obrigatório.' }),
  role: z.enum(['client', 'professional', 'admin']),
  serviceIds: z.array(z.string()).optional(),
  phoneNumber: z.string().optional(),
  birthDate: z.string().optional(),
  address: z.string().optional(),
  photoURL: z.string().optional(),
  agendaConsultar: z.boolean(),
  agendaIncluirTelefone: z.boolean(),
});

type UserManagementFormValues = z.infer<typeof formSchema>;

export default function EditUserPage() {
  const router = useRouter();
  const params = useParams();
  const userId = params?.id as string;

  const { userProfile: adminProfile, isLoading: isAdminLoading } = useUserProfile();
  const firestore = useFirestore();
  const { toast } = useToast();

  const [isSaving, setIsSaving] = useState(false);
  const [isDisabling, setIsDisabling] = useState(false);

  const userRef = useMemoFirebase(() => {
    if (firestore && userId && adminProfile?.role === 'admin') {
      return doc(firestore, 'users', userId);
    }
    return null;
  }, [firestore, userId, adminProfile]);

  const { data: user, isLoading: isUserLoading, error: userError } = useDoc<UserProfile>(userRef);

  const servicesCollection = useMemoFirebase(() => (firestore ? collection(firestore, 'services') : null), [firestore]);
  const { data: allServices, isLoading: areServicesLoading } = useCollection<ServiceWithId>(servicesCollection);

  const form = useForm<UserManagementFormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: '',
      role: 'client',
      serviceIds: [],
      phoneNumber: '',
      birthDate: '',
      address: '',
      photoURL: '',
      agendaConsultar: true,
      agendaIncluirTelefone: false,
    },
  });

  useEffect(() => {
    if (!isAdminLoading && adminProfile?.role !== 'admin') {
      router.push('/team');
    }
  }, [isAdminLoading, adminProfile, router]);

  useEffect(() => {
    if (user) {
      form.reset({
        name: user.name,
        role: user.role,
        serviceIds: user.serviceIds || [],
        phoneNumber: user.phoneNumber || '',
        birthDate: user.birthDate || '',
        address: user.address || '',
        photoURL: user.photoURL || '',
        agendaConsultar: user.agendaWhatsapp?.consultar !== false,
        agendaIncluirTelefone: user.agendaWhatsapp?.incluirTelefoneCliente === true,
      });
    }
  }, [user, form]);

  const watchedRole = form.watch('role');
  const watchedPhone = form.watch('phoneNumber');
  const watchedAgendaConsultar = form.watch('agendaConsultar');

  async function onSubmit(values: UserManagementFormValues) {
    if (!firestore || !user) return;
    setIsSaving(true);

    const userToUpdateRef = doc(firestore, 'users', user.id);
    const updatedData: Partial<UserProfile> = {
      name: values.name,
      role: values.role,
      serviceIds: values.role === 'professional' ? values.serviceIds : [],
      phoneNumber: values.phoneNumber,
      birthDate: values.birthDate,
      address: values.address,
      photoURL: values.photoURL,
    };
    // Opções de agenda pelo WhatsApp (campos com ponto: preserva as demais opções do bloco)
    const payload: Record<string, unknown> = { ...updatedData };
    if (values.role === 'professional') {
      payload['agendaWhatsapp.consultar'] = values.agendaConsultar;
      payload['agendaWhatsapp.incluirTelefoneCliente'] = values.agendaIncluirTelefone;
    }

    updateDoc(userToUpdateRef, payload)
      .then(() => {
        toast({
          title: 'Membro atualizado!',
          description: `Os dados de ${user.name} foram atualizados.`,
        });
        router.push('/team');
      })
      .catch((serverError) => {
        const permissionError = new FirestorePermissionError({
          path: userToUpdateRef.path,
          operation: 'update',
          requestResourceData: payload,
        });
        errorEmitter.emit('permission-error', permissionError);
        toast({
          variant: 'destructive',
          title: 'Erro ao atualizar',
          description: 'Você não tem permissão para alterar este membro.',
        });
      })
      .finally(() => {
        setIsSaving(false);
      });
  }

  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploadingPhoto(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('folder', 'uploads/team');
      
      const response = await authFetch('/api/upload', { method: 'POST', body: formData });
      const data = await response.json();
      
      if (!response.ok) {
        throw new Error(data.error || 'Falha no upload');
      }

      form.setValue('photoURL', data.url, { shouldDirty: true });
      toast({ title: 'Upload concluído', description: 'A foto foi enviada com sucesso.' });
    } catch (error: any) {
      console.error('Error uploading photo:', error);
      toast({ variant: 'destructive', title: 'Erro no Upload', description: error?.message || 'Não foi possível enviar a foto.' });
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const handleToggleDisable = async () => {
    if (!firestore || !user) return;
    setIsDisabling(true);
    const userToUpdateRef = doc(firestore, 'users', user.id);
    const newDisabledState = !user.disabled;

    updateDoc(userToUpdateRef, { disabled: newDisabledState })
      .then(() => {
        toast({
          title: `Membro ${newDisabledState ? 'Desativado' : 'Reativado'}`,
          description: `${user.name} foi ${newDisabledState ? 'desativado' : 'reativado'} com sucesso.`,
        });
      })
      .catch((serverError) => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({
          path: userToUpdateRef.path,
          operation: 'update',
          requestResourceData: { disabled: newDisabledState },
        }));
        toast({
          variant: 'destructive',
          title: 'Erro na operação',
          description: 'Você não tem permissão para alterar o status deste membro.',
        });
      })
      .finally(() => {
        setIsDisabling(false);
      });
  };

  const isLoading = isAdminLoading || (adminProfile?.role === 'admin' && (isUserLoading || areServicesLoading));

  if (isLoading || (adminProfile?.role === 'admin' && !user)) {
    return (
      <div className="flex-1 space-y-4 p-4 md:p-8 pt-6">
        <div className="flex items-center gap-4 mb-6">
          <Button variant="outline" size="icon" asChild>
            <Link href="/team">
              <ArrowLeft className="h-4 w-4" />
            </Link>
          </Button>
          <h1 className="text-3xl font-headline font-bold tracking-tight">
            Editar Membro
          </h1>
        </div>
        <Card>
          <CardHeader>
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-4 w-72" />
          </CardHeader>
          <CardContent className="space-y-8">
            <div className="space-y-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-10 w-full" />
            </div>
            <div className="flex justify-end gap-2">
              <Skeleton className="h-10 w-24" />
              <Skeleton className="h-10 w-24" />
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (userError) {
    return <div className="p-8 text-center text-destructive">Erro ao carregar os dados do membro. Verifique suas permissões.</div>;
  }

  if (!user && adminProfile?.role === 'admin' && !isUserLoading) {
    return <div className="p-8 text-center text-destructive">Membro não encontrado.</div>;
  }

  if (!user) {
    return null;
  }


  return (
    <div className="flex-1 space-y-6 p-4 md:p-8 pt-6">
      <div className="flex items-center gap-4">
        <Button variant="outline" size="icon" asChild>
          <Link href="/team">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <h1 className="text-3xl font-headline font-bold tracking-tight">
          Editar Membro
        </h1>
      </div>
      <Card className="w-full max-w-2xl">
        <CardHeader>
          <CardTitle className="font-headline">Gerenciar {user.name}</CardTitle>
          <CardDescription>Altere o nome, função e as permissões do membro.</CardDescription>
        </CardHeader>
        <CardContent>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input id="email" value={user.email || ''} readOnly disabled />
              </div>

              <FormField control={form.control} name="photoURL" render={({ field }) => (
                <FormItem className="flex flex-col sm:items-center gap-4 sm:flex-row p-4 border rounded-xl bg-muted/20">
                  <div className="flex-shrink-0 w-24 h-24 rounded-full overflow-hidden border-2 border-border bg-muted flex items-center justify-center">
                    {field.value ? (
                      <img src={field.value} alt="Foto de perfil" className="w-full h-full object-cover" />
                    ) : (
                      <User className="w-10 h-10 text-muted-foreground" />
                    )}
                  </div>
                  <div className="flex flex-col gap-2 w-full sm:w-auto">
                    <FormLabel>Foto de Perfil</FormLabel>
                    <div className="relative inline-block">
                      <Input
                        type="file"
                        accept="image/*"
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                        onChange={handlePhotoUpload}
                        disabled={isUploadingPhoto}
                      />
                      <Button type="button" variant="outline" disabled={isUploadingPhoto}>
                        {isUploadingPhoto ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Upload className="h-4 w-4 mr-2" />}
                        {field.value ? 'Trocar Foto' : 'Enviar Foto'}
                      </Button>
                    </div>
                    <FormDescription>Ideal para profissionais se conectarem com clientes.</FormDescription>
                  </div>
                  <FormMessage />
                </FormItem>
              )} />

              <FormField control={form.control} name="name" render={({ field }) => (
                <FormItem>
                  <FormLabel>Nome Completo</FormLabel>
                  <FormControl>
                    <Input placeholder="Nome do usuário" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField
                control={form.control}
                name="phoneNumber"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Telefone</FormLabel>
                    <FormControl>
                      <Input placeholder="(99) 99999-9999" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="birthDate"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Data de Nascimento</FormLabel>
                    <FormControl>
                      <Input type="date" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="address"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Endereço</FormLabel>
                    <FormControl>
                      <Input placeholder="Endereço completo" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="role"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Função do Usuário</FormLabel>
                    {/* O Select dispara troca para "" quando o formulário recarrega (form.reset): ignorar vazio */}
                    <Select onValueChange={(v) => { if (v) field.onChange(v); }} value={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Selecione uma função" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="client">Cliente</SelectItem>
                        <SelectItem value="professional">Profissional</SelectItem>
                        <SelectItem value="admin">Admin</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {watchedRole === 'professional' && allServices && (
                <FormField
                  control={form.control}
                  name="serviceIds"
                  render={({ field }) => (
                    <FormItem>
                      <div className="mb-4">
                        <FormLabel className="text-base">Serviços Habilitados</FormLabel>
                        <p className="text-sm text-muted-foreground">
                          Selecione os serviços que este profissional pode executar.
                        </p>
                      </div>
                      <ScrollArea className="h-48 rounded-md border p-4">
                        {allServices.map((service) => (
                          <FormItem key={service.id} className="flex flex-row items-start space-x-3 space-y-0 mb-4">
                            <FormControl>
                              <Checkbox
                                checked={field.value?.includes(service.id)}
                                onCheckedChange={(checked) => {
                                  return checked
                                    ? field.onChange([...(field.value || []), service.id])
                                    : field.onChange(
                                      (field.value || []).filter(
                                        (value) => value !== service.id
                                      )
                                    );
                                }}
                              />
                            </FormControl>
                            <FormLabel className="font-normal">
                              {service.name}
                            </FormLabel>
                          </FormItem>
                        ))}
                      </ScrollArea>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              )}



              {watchedRole === 'professional' && (
                <div className="space-y-4 rounded-lg border p-4">
                  <div>
                    <h3 className="font-semibold">Agenda pelo WhatsApp</h3>
                    <p className="text-sm text-muted-foreground">
                      O profissional manda &ldquo;agenda&rdquo;, &ldquo;agenda amanhã&rdquo;, &ldquo;agenda sexta&rdquo; ou &ldquo;próximo cliente&rdquo; para o
                      WhatsApp da barbearia e recebe a agenda dele. Não gera custo.
                    </p>
                  </div>
                  <FormField
                    control={form.control}
                    name="agendaConsultar"
                    render={({ field }) => (
                      <FormItem className="flex flex-row items-start space-x-3 space-y-0">
                        <FormControl>
                          <Checkbox checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} />
                        </FormControl>
                        <div className="space-y-1 leading-none">
                          <FormLabel>Permitir consultar a agenda pelo WhatsApp</FormLabel>
                          <FormDescription>Funciona a partir do telefone cadastrado acima.</FormDescription>
                        </div>
                      </FormItem>
                    )}
                  />
                  {watchedAgendaConsultar && !(watchedPhone || '').replace(/\D/g, '') && (
                    <p className="text-sm text-amber-600">Cadastre o telefone (com DDD) do profissional para ele poder consultar a agenda.</p>
                  )}
                  <FormField
                    control={form.control}
                    name="agendaIncluirTelefone"
                    render={({ field }) => (
                      <FormItem className="flex flex-row items-start space-x-3 space-y-0">
                        <FormControl>
                          <Checkbox checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} disabled={!watchedAgendaConsultar} />
                        </FormControl>
                        <div className="space-y-1 leading-none">
                          <FormLabel>Incluir o telefone dos clientes na agenda</FormLabel>
                          <FormDescription>Os números ficam salvos no celular do profissional.</FormDescription>
                        </div>
                      </FormItem>
                    )}
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-4">
                <Button type="button" variant="ghost" asChild>
                  <Link href="/team">Cancelar</Link>
                </Button>
                <Button type="submit" disabled={isSaving}>
                  {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Salvar Alterações
                </Button>
              </div>
            </form>
          </Form>
        </CardContent>
      </Card>



      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="font-headline">Status da Conta</CardTitle>
          <CardDescription>
            Ative ou desative o acesso do usuário à plataforma.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between rounded-lg border border-dashed p-4">
            <div>
              <h3 className="font-semibold">
                {user.disabled ? 'Reativar Conta' : 'Desativar Conta'}
              </h3>
              <p className="text-sm text-muted-foreground">
                {user.disabled ? 'Permitir que este usuário faça login novamente.' : 'Impedir que este usuário faça login.'}
              </p>
            </div>
            <Button variant={user.disabled ? 'secondary' : 'outline'} onClick={handleToggleDisable} disabled={isDisabling}>
              {isDisabling && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {user.disabled ? 'Reativar' : 'Desativar'}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
